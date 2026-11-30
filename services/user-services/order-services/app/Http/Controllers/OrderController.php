<?php

namespace App\Http\Controllers;

use App\Models\Cart;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Services\IamAuthService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class OrderController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }


    public function checkout(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $request->validate([
            'ma_nguoi_dung'         => 'nullable|integer|min:1',
            'ten_nguoi_nhan'        => 'required|string|max:255',
            'so_dien_thoai_nhan'    => 'required|string|max:20',
            'dia_chi_giao_hang'     => 'required|string',
            'ma_phuong_thuc'        => 'required|integer|min:1',
            'ma_doi_tac_van_chuyen' => 'nullable|string|max:50',
            'phi_van_chuyen'        => 'nullable|numeric|min:0',
            'tien_giam_gia'         => 'nullable|numeric|min:0',
            'ma_giam_gia'           => 'nullable|integer|min:1',
            'code_giam_gia'         => 'nullable|string|max:50',
            'voucher_code'          => 'nullable|string|max:50',
            'ghi_chu'               => 'nullable|string',
            'items'                 => 'required|array|min:1',
            'items.*.ma_bien_the'   => 'required|integer|min:1',
            'items.*.ten_san_pham'  => 'nullable|string|max:255',
            'items.*.kich_co'       => 'nullable|string|max:20',
            'items.*.mau_sac'       => 'nullable|string|max:50',
            'items.*.so_luong'      => 'required|integer|min:1',
            'items.*.don_gia'       => 'nullable|numeric|min:0',
        ]);

        [$ownerUserId, $ownerError] = $this->resolveAuthorizedUserId(
            $request,
            $this->iamAuth,
            $authUser,
            null,
            'Không thể xác định người dùng đặt hàng cho phiên đăng nhập này.'
        );
        if ($ownerError) {
            return $ownerError;
        }

        [$idempotencyKey, $keyError] = $this->validateIdempotencyKey($request);
        if ($keyError) {
            return $keyError;
        }

        $requestedQuantities = $this->normalizeRequestedItems($request->input('items', []));
        $paymentMethodId = (int) $request->input('ma_phuong_thuc');
        $requestHash = $this->buildCheckoutRequestHash($ownerUserId, $paymentMethodId, $request, $requestedQuantities);

        $existingOrder = $this->findIdempotentOrder($ownerUserId, $idempotencyKey);
        if ($existingOrder) {
            return $this->respondIdempotentOrder($existingOrder, $requestHash);
        }

        $paymentMethod = DB::table('phuongthucthanhtoan')
            ->where('ma_phuong_thuc', $paymentMethodId)
            ->first(['ma_phuong_thuc', 'kich_hoat']);

        if (!$paymentMethod || !(bool) $paymentMethod->kich_hoat) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Phương thức thanh toán không hợp lệ hoặc đã tạm ngưng.',
            ], 422);
        }

        [$shippingPartnerLabel, $shippingError] = $this->resolveShippingPartner($request);
        if ($shippingError) {
            return $shippingError;
        }

        $vipBenefits = $this->getVipBenefits($request, $ownerUserId);

        DB::beginTransaction();

        try {
            $lockedExisting = $this->findIdempotentOrder($ownerUserId, $idempotencyKey, true);
            if ($lockedExisting) {
                DB::rollBack();
                return $this->respondIdempotentOrder($lockedExisting, $requestHash);
            }

            $itemsResult = $this->deductInventoryAndCalculateTotal($requestedQuantities);
            if (!$itemsResult['ok']) {
                DB::rollBack();

                if ($itemsResult['status'] === 409) {
                    $concurrentOrder = $this->findIdempotentOrder($ownerUserId, $idempotencyKey);
                    if ($concurrentOrder) {
                        return $this->respondIdempotentOrder($concurrentOrder, $requestHash);
                    }
                }

                return response()->json([
                    'status'  => 'error',
                    'message' => $itemsResult['message'],
                ], $itemsResult['status']);
            }

            $totalProductCost = $itemsResult['total_product_cost'];
            $resolvedItems = $itemsResult['resolved_items'];
            $variantIds = $itemsResult['variant_ids'];

            $shippingFee = $this->calculateShippingFee($totalProductCost, $vipBenefits);
            $vipPercent = max(0.0, min(100.0, (float) ($vipBenefits['discount_percent'] ?? 0)));
            $vipDiscount = (int) round(($totalProductCost * $vipPercent) / 100);

            $voucherResult = $this->applyVoucher($request, $totalProductCost);
            if (!$voucherResult['ok']) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => $voucherResult['message'],
                ], $voucherResult['status']);
            }

            $totalDiscount = min($totalProductCost, max(0, $vipDiscount + $voucherResult['discount']));
            $grandTotal = $totalProductCost - $totalDiscount + $shippingFee;

            $orderNote = $this->formatOrderNoteWithShippingPartner($request->ghi_chu, $shippingPartnerLabel);

            $order = Order::create([
                'ma_nguoi_dung'       => $ownerUserId,
                'ten_nguoi_nhan'      => $request->ten_nguoi_nhan,
                'so_dien_thoai_nhan'  => $request->so_dien_thoai_nhan,
                'dia_chi_giao_hang'   => $request->dia_chi_giao_hang,
                'tong_tien_hang'      => $totalProductCost,
                'tien_giam_gia'       => $totalDiscount,
                'phi_van_chuyen'      => $shippingFee,
                'tong_thanh_toan'     => $grandTotal,
                'trang_thai_don_hang' => 'PENDING',
                'ma_giam_gia'         => $voucherResult['ma_giam_gia'],
                'ghi_chu'             => $orderNote,
                'idempotency_key'     => $idempotencyKey,
                'request_hash'        => $requestHash,
                'ngay_dat'            => now(),
                'ngay_cap_nhat'       => now(),
            ]);

            foreach ($resolvedItems as $item) {
                OrderItem::create([
                    'ma_don_hang'  => $order->ma_don_hang,
                    'ma_bien_the'  => $item['ma_bien_the'],
                    'ten_san_pham' => $item['ten_san_pham'],
                    'kich_co'      => $item['kich_co'],
                    'mau_sac'      => $item['mau_sac'],
                    'so_luong'     => $item['so_luong'],
                    'don_gia'      => $item['don_gia'],
                ]);
            }

            Payment::create([
                'ma_don_hang'           => $order->ma_don_hang,
                'ma_phuong_thuc'        => $paymentMethodId,
                'so_tien'               => $grandTotal,
                'trang_thai_thanh_toan' => 'PENDING',
                'ngay_tao'              => now(),
            ]);

            $this->clearPurchasedCartItems($ownerUserId, $variantIds);

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();

            if ($this->isDuplicateKeyError($e)) {
                $existingAfterRace = $this->findIdempotentOrder($ownerUserId, $idempotencyKey);
                if ($existingAfterRace) {
                    return $this->respondIdempotentOrder($existingAfterRace, $requestHash);
                }

                return response()->json([
                    'status'  => 'error',
                    'message' => 'Yêu cầu đặt hàng đang được xử lý. Vui lòng thử lại với cùng Idempotency-Key.',
                ], 409);
            }

            Log::error('Checkout failed', [
                'user_id'         => $ownerUserId,
                'idempotency_key' => $idempotencyKey,
                'error'           => $e->getMessage(),
            ]);

            return response()->json([
                'status'  => 'error',
                'message' => 'Co loi xay ra trong qua trinh dat hang',
            ], 500);
        }

        $this->syncCatalogAfterCheckout((int) $order->ma_don_hang, $resolvedItems);

        $order->load(['items', 'payment']);
        if ($shippingPartnerLabel) {
            $order->setAttribute('don_vi_van_chuyen', $shippingPartnerLabel);
        }

        return response()->json([
            'message'           => 'Dat hang thanh cong',
            'idempotent_replay' => false,
            'data'              => $order,
        ], 200);
    }

    public function getMyOrders(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $userId = $authUser['ma_nguoi_dung'] ?? null;
        if ($userId === null) {
            return response()->json(['data' => []], 200);
        }

        $orders = Order::with(['items', 'payment'])
            ->where('ma_nguoi_dung', (int) $userId)
            ->orderBy('ngay_dat', 'desc')
            ->get();

        $this->enrichOrdersWithProductInfo($orders);

        return response()->json(['data' => $orders], 200);
    }

    public function getOrders(Request $request, $userID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        if (!is_numeric($userID) || (int) $userID <= 0) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Mã người dùng không hợp lệ.',
            ], 422);
        }

        [$userId, $ownerError] = $this->resolveAuthorizedUserId($request, $this->iamAuth, $authUser, (int) $userID);
        if ($ownerError) {
            return $ownerError;
        }

        $orders = Order::with(['items', 'payment'])
            ->where('ma_nguoi_dung', $userId)
            ->orderBy('ngay_dat', 'desc')
            ->get();

        $this->enrichOrdersWithProductInfo($orders);

        return response()->json(['data' => $orders], 200);
    }

    public function getOrderDetail(Request $request, $orderID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $order = Order::with(['items', 'payment'])->find($orderID);
        if (!$order) {
            return response()->json(['message' => 'Khong tim thay don hang'], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($authUser, (int) $order->ma_nguoi_dung)) {
            return $denied;
        }

        $this->enrichOrdersWithProductInfo(collect([$order]));

        return response()->json(['data' => $order], 200);
    }

    public function confirmReceived(Request $request, $orderID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        DB::beginTransaction();

        try {
            $order = Order::with(['items', 'payment'])
                ->where('ma_don_hang', $orderID)
                ->lockForUpdate()
                ->first();

            if (!$order) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Không tìm thấy đơn hàng.',
                ], 404);
            }

            if ($denied = $this->iamAuth->authorizeOwner($authUser, (int) $order->ma_nguoi_dung)) {
                DB::rollBack();
                return $denied;
            }

            $updated = DB::table('donhang')
                ->where('ma_don_hang', $order->ma_don_hang)
                ->where('trang_thai_don_hang', 'SHIPPED')
                ->update([
                    'trang_thai_don_hang' => 'DELIVERED',
                    'ngay_cap_nhat'       => now(),
                ]);

            if ($updated !== 1) {
                DB::rollBack();
                $message = $order->trang_thai_don_hang === 'DELIVERED'
                    ? 'Đơn hàng đã được xác nhận giao thành công trước đó.'
                    : "Chỉ đơn hàng đang giao hàng mới có thể xác nhận đã nhận hàng (trạng thái hiện tại: {$order->trang_thai_don_hang}).";

                return response()->json([
                    'status'  => 'error',
                    'message' => $message,
                ], 409);
            }

            $codMethodId = (int) config('payment.methods.cod', 1);
            if ($order->payment
                && (int) $order->payment->ma_phuong_thuc === $codMethodId
                && $order->payment->trang_thai_thanh_toan === 'PENDING'
            ) {
                $order->payment->update([
                    'trang_thai_thanh_toan' => 'SUCCESS',
                    'ngay_thanh_toan'       => now(),
                ]);
            }

            DB::commit();

            $freshOrder = $order->fresh(['items', 'payment']);
            $this->enrichOrdersWithProductInfo(collect([$freshOrder]));

            return response()->json([
                'status'  => 'success',
                'message' => 'Xác nhận đã nhận hàng thành công!',
                'data'    => $freshOrder,
            ], 200);
        } catch (\Throwable $e) {
            DB::rollBack();

            Log::error('Confirm received failed', [
                'order_id' => $orderID,
                'error'    => $e->getMessage(),
            ]);

            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể xác nhận đã nhận hàng.',
            ], 500);
        }
    }

    public function cancelOrder(Request $request, $orderID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $cancelledOrder = null;

        DB::beginTransaction();

        try {
            $order = Order::with(['items', 'payment'])
                ->where('ma_don_hang', $orderID)
                ->lockForUpdate()
                ->first();

            if (!$order) {
                DB::rollBack();
                return response()->json(['message' => 'Khong tim thay don hang'], 404);
            }

            if ($denied = $this->iamAuth->authorizeOwner($authUser, (int) $order->ma_nguoi_dung)) {
                DB::rollBack();
                return $denied;
            }

            $updated = DB::table('donhang')
                ->where('ma_don_hang', $order->ma_don_hang)
                ->where('trang_thai_don_hang', 'PENDING')
                ->update([
                    'trang_thai_don_hang' => 'CANCELLED',
                    'ngay_cap_nhat'       => now(),
                ]);

            if ($updated !== 1) {
                DB::rollBack();
                $message = $order->trang_thai_don_hang === 'CANCELLED'
                    ? 'Đơn hàng đã được hủy trước đó.'
                    : "Không thể hủy đơn hàng ở trạng thái '{$order->trang_thai_don_hang}'. Chỉ đơn hàng PENDING mới có thể hủy.";

                return response()->json([
                    'status'  => 'error',
                    'message' => $message,
                ], 409);
            }

            $this->restoreInventoryAndVoucher($order);

            DB::commit();

            $cancelledOrder = $order->fresh(['items', 'payment']);
        } catch (\Throwable $e) {
            DB::rollBack();

            Log::error('Cancel order failed', [
                'order_id' => $orderID,
                'error'    => $e->getMessage(),
            ]);

            return response()->json([
                'status'  => 'error',
                'message' => 'Có lỗi xảy ra khi hủy đơn hàng.',
            ], 500);
        }

        PaymentController::clearCachedPaymentSessions((int) $cancelledOrder->ma_don_hang);
        self::notifyCatalogReleaseInventory($cancelledOrder);

        return response()->json([
            'message' => 'Huy don hang thanh cong',
            'data'    => $cancelledOrder,
        ], 200);
    }

    public function verifyPurchase(Request $request, $orderID)
    {
        $configuredKey = trim((string) config('payment.internal_api_key', ''));
        if ($configuredKey === '') {
            Log::error('INTERNAL_API_KEY is not configured for verifyPurchase endpoint');

            return response()->json([
                'eligible'    => false,
                'reason_code' => 'INTERNAL_AUTH_NOT_CONFIGURED',
                'message'     => 'Dịch vụ chưa cấu hình INTERNAL_API_KEY.',
                'order'       => null,
            ], 503);
        }

        $providedKey = (string) $request->header('X-Internal-Api-Key', '');
        if ($providedKey === '' || !hash_equals($configuredKey, $providedKey)) {
            return response()->json([
                'eligible'    => false,
                'reason_code' => 'UNAUTHORIZED_INTERNAL_CALL',
                'message'     => 'Internal API key không hợp lệ hoặc bị thiếu.',
                'order'       => null,
            ], 401);
        }

        $validated = $request->validate([
            'ma_nguoi_dung'     => 'required|integer|min:1',
            'ma_san_pham'       => 'nullable|integer|min:1',
            'ma_bien_the'       => 'nullable|integer|min:1',
            'require_delivered' => 'nullable|in:0,1,true,false',
        ]);

        $userId = (int) $validated['ma_nguoi_dung'];
        $productId = isset($validated['ma_san_pham']) ? (int) $validated['ma_san_pham'] : null;
        $variantId = isset($validated['ma_bien_the']) ? (int) $validated['ma_bien_the'] : null;
        $requireDelivered = !isset($validated['require_delivered'])
            ? true
            : in_array(strtolower((string) $validated['require_delivered']), ['1', 'true'], true);

        $order = Order::find($orderID);
        if (!$order) {
            return response()->json([
                'eligible'    => false,
                'reason_code' => 'ORDER_NOT_FOUND',
                'message'     => 'Không tìm thấy đơn hàng.',
                'checks'      => [
                    'order_exists' => false,
                    'is_owner'     => false,
                    'is_delivered' => false,
                    'has_product'  => $productId !== null ? false : null,
                    'has_variant'  => $variantId !== null ? false : null,
                ],
                'order' => null,
            ], 404);
        }

        $itemRows = DB::table('chitietdonhang')
            ->leftJoin('bienthesanpham', 'chitietdonhang.ma_bien_the', '=', 'bienthesanpham.ma_bien_the')
            ->where('chitietdonhang.ma_don_hang', $order->ma_don_hang)
            ->select('chitietdonhang.ma_bien_the', 'bienthesanpham.ma_san_pham')
            ->get();

        $variantIds = [];
        $productIds = [];
        foreach ($itemRows as $row) {
            if ($row->ma_bien_the !== null) {
                $variantIds[] = (int) $row->ma_bien_the;
            }
            if ($row->ma_san_pham !== null) {
                $productIds[] = (int) $row->ma_san_pham;
            }
        }
        $variantIds = array_values(array_unique($variantIds));
        $productIds = array_values(array_unique($productIds));

        $isOwner = ((int) $order->ma_nguoi_dung === $userId);
        $isDelivered = ($order->trang_thai_don_hang === 'DELIVERED');
        $hasProduct = $productId !== null ? in_array($productId, $productIds, true) : null;
        $hasVariant = $variantId !== null ? in_array($variantId, $variantIds, true) : null;

        $eligible = true;
        $reasonCode = 'ELIGIBLE';
        $message = 'Xác minh đơn hàng hợp lệ.';

        if (!$isOwner) {
            $eligible = false;
            $reasonCode = 'NOT_ORDER_OWNER';
            $message = 'Bạn không phải chủ sở hữu của đơn hàng này.';
        } elseif ($requireDelivered && !$isDelivered) {
            $eligible = false;
            $reasonCode = 'ORDER_NOT_DELIVERED';
            $message = "Đơn hàng hiện ở trạng thái '{$order->trang_thai_don_hang}', chỉ đơn hàng đã giao (DELIVERED) mới được thực hiện thao tác này.";
        } elseif ($productId !== null && !$hasProduct) {
            $eligible = false;
            $reasonCode = 'PRODUCT_NOT_IN_ORDER';
            $message = 'Sản phẩm này không có trong đơn hàng đã chọn.';
        } elseif ($variantId !== null && !$hasVariant) {
            $eligible = false;
            $reasonCode = 'VARIANT_NOT_IN_ORDER';
            $message = 'Biến thể sản phẩm này không có trong đơn hàng đã chọn.';
        }

        return response()->json([
            'eligible'    => $eligible,
            'reason_code' => $reasonCode,
            'message'     => $message,
            'checks'      => [
                'order_exists' => true,
                'is_owner'     => $isOwner,
                'is_delivered' => $isDelivered,
                'has_product'  => $hasProduct,
                'has_variant'  => $hasVariant,
            ],
            'order' => [
                'ma_don_hang'         => (int) $order->ma_don_hang,
                'ma_nguoi_dung'       => (int) $order->ma_nguoi_dung,
                'trang_thai_don_hang' => $order->trang_thai_don_hang,
                'product_ids'         => $productIds,
                'variant_ids'         => $variantIds,
            ],
        ], 200);
    }

    public static function notifyCatalogReleaseInventory(Order $order): void
    {
        $catalogUrl = rtrim((string) env('CATALOG_SERVICE_URL', ''), '/');
        if ($catalogUrl === '') {
            return;
        }

        foreach ($order->items as $item) {
            $variantId = (int) $item->ma_bien_the;
            $qty = (int) $item->so_luong;

            try {
                $response = Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/inventory/adjust", [
                    'transactionId' => "ORDER-{$order->ma_don_hang}-RELEASE-V{$variantId}",
                    'variantId'     => $variantId,
                    'quantity'      => $qty,
                    'action'        => 'RELEASE',
                ]);

                if (!$response->successful()) {
                    Log::warning('Catalog inventory release returned non-2xx', [
                        'order_id'   => (int) $order->ma_don_hang,
                        'variant_id' => $variantId,
                        'action'     => 'RELEASE',
                        'http_code'  => $response->status(),
                    ]);
                }
            } catch (\Throwable $e) {
                Log::warning('Catalog inventory release sync failed', [
                    'order_id'   => (int) $order->ma_don_hang,
                    'variant_id' => $variantId,
                    'action'     => 'RELEASE',
                    'error'      => $e->getMessage(),
                ]);
            }
        }
    }

    private function validateIdempotencyKey(Request $request): array
    {
        $rawKey = $request->header('Idempotency-Key');
        $key = is_string($rawKey) ? trim($rawKey) : '';

        if ($key === '') {
            return [
                null,
                response()->json([
                    'status'  => 'error',
                    'message' => 'Thiếu HTTP Header Idempotency-Key. Vui lòng gửi mã định danh duy nhất cho yêu cầu đặt hàng.',
                ], 422),
            ];
        }

        if (strlen($key) < 8 || strlen($key) > 100 || !preg_match('/^[A-Za-z0-9._-]+$/', $key)) {
            return [
                null,
                response()->json([
                    'status'  => 'error',
                    'message' => 'Header Idempotency-Key không hợp lệ (độ dài 8-100 ký tự, chỉ gồm chữ, số, -, _, .).',
                ], 422),
            ];
        }

        return [$key, null];
    }

    private function normalizeRequestedItems(array $items): array
    {
        $quantities = [];
        foreach ($items as $item) {
            $variantId = (int) $item['ma_bien_the'];
            $qty = (int) $item['so_luong'];
            $quantities[$variantId] = ($quantities[$variantId] ?? 0) + $qty;
        }
        ksort($quantities);

        return $quantities;
    }

    private function buildCheckoutRequestHash(int $ownerUserId, int $paymentMethodId, Request $request, array $requestedQuantities): string
    {
        $voucherCode = strtoupper(trim((string) ($request->input('code_giam_gia') ?? $request->input('voucher_code') ?? '')));
        $shippingCode = strtolower(trim((string) ($request->input('ma_doi_tac_van_chuyen') ?? '')));

        return hash('sha256', json_encode([
            'ma_nguoi_dung'         => $ownerUserId,
            'ten_nguoi_nhan'        => trim((string) $request->input('ten_nguoi_nhan')),
            'so_dien_thoai_nhan'    => trim((string) $request->input('so_dien_thoai_nhan')),
            'dia_chi_giao_hang'     => trim((string) $request->input('dia_chi_giao_hang')),
            'ma_phuong_thuc'        => $paymentMethodId,
            'ma_doi_tac_van_chuyen' => $shippingCode,
            'ma_giam_gia'           => $request->filled('ma_giam_gia') ? (int) $request->input('ma_giam_gia') : null,
            'code_giam_gia'         => $voucherCode,
            'ghi_chu'               => trim((string) ($request->input('ghi_chu') ?? '')),
            'items'                 => $requestedQuantities,
        ], JSON_UNESCAPED_UNICODE));
    }

    private function findIdempotentOrder(int $userId, string $idempotencyKey, bool $lock = false): ?Order
    {
        $query = Order::with(['items', 'payment'])
            ->where('ma_nguoi_dung', $userId)
            ->where('idempotency_key', $idempotencyKey);

        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->first();
    }

    private function respondIdempotentOrder(Order $existingOrder, string $requestHash): JsonResponse
    {
        $storedHash = (string) ($existingOrder->request_hash ?? '');
        if ($storedHash !== '' && !hash_equals($storedHash, $requestHash)) {
            return response()->json([
                'status'  => 'error',
                'code'    => 'IDEMPOTENCY_KEY_CONFLICT',
                'message' => 'Idempotency-Key đã được sử dụng cho một đơn hàng khác nội dung.',
            ], 409);
        }

        $loadedOrder = $existingOrder->load(['items', 'payment']);
        $shippingPartner = $this->extractShippingPartnerFromNote($loadedOrder->ghi_chu ?? null);
        if ($shippingPartner) {
            $loadedOrder->setAttribute('don_vi_van_chuyen', $shippingPartner);
        }

        return response()->json([
            'message'           => 'Dat hang thanh cong',
            'idempotent_replay' => true,
            'data'              => $loadedOrder,
        ], 200);
    }

    private function isDuplicateKeyError(\Throwable $e): bool
    {
        $message = strtolower($e->getMessage());

        return (string) $e->getCode() === '23000'
            || str_contains($message, 'duplicate entry')
            || str_contains($message, 'unique constraint failed');
    }

    private function deductInventoryAndCalculateTotal(array $requestedQuantities): array
    {
        $totalProductCost = 0;
        $resolvedItems = [];
        $variantIds = [];

        foreach ($requestedQuantities as $variantId => $qty) {
            $variant = DB::table('bienthesanpham')
                ->join('sanpham', 'bienthesanpham.ma_san_pham', '=', 'sanpham.ma_san_pham')
                ->where('bienthesanpham.ma_bien_the', $variantId)
                ->select(
                    'bienthesanpham.ma_bien_the',
                    'bienthesanpham.ma_san_pham',
                    'bienthesanpham.kich_co',
                    'bienthesanpham.mau_sac',
                    'bienthesanpham.so_luong_kho',
                    'sanpham.ten_san_pham',
                    'sanpham.gia_goc',
                    'sanpham.gia_khuyen_mai',
                    'sanpham.trang_thai'
                )
                ->lockForUpdate()
                ->first();

            if (!$variant) {
                return ['ok' => false, 'status' => 422, 'message' => "Biến thể sản phẩm #{$variantId} không tồn tại."];
            }

            if (strtoupper((string) $variant->trang_thai) !== 'ACTIVE') {
                return ['ok' => false, 'status' => 422, 'message' => "Sản phẩm '{$variant->ten_san_pham}' hiện đã ngừng kinh doanh."];
            }

            $basePrice = (int) round((float) $variant->gia_goc);
            $promoPrice = $variant->gia_khuyen_mai !== null ? (int) round((float) $variant->gia_khuyen_mai) : null;
            $unitPrice = ($promoPrice !== null && $promoPrice > 0 && $promoPrice < $basePrice)
                ? $promoPrice
                : $basePrice;

            $affected = DB::table('bienthesanpham')
                ->where('ma_bien_the', $variantId)
                ->where('so_luong_kho', '>=', $qty)
                ->decrement('so_luong_kho', $qty);

            if ($affected !== 1) {
                return [
                    'ok'      => false,
                    'status'  => 409,
                    'message' => "Sản phẩm '{$variant->ten_san_pham}' (size {$variant->kich_co}, màu {$variant->mau_sac}) không đủ tồn kho (còn {$variant->so_luong_kho}, yêu cầu {$qty}).",
                ];
            }

            $totalProductCost += $qty * $unitPrice;
            $variantIds[] = $variantId;
            $resolvedItems[] = [
                'ma_bien_the'  => $variantId,
                'ma_san_pham'  => (int) $variant->ma_san_pham,
                'ten_san_pham' => (string) $variant->ten_san_pham,
                'kich_co'      => (string) $variant->kich_co,
                'mau_sac'      => (string) $variant->mau_sac,
                'so_luong'     => $qty,
                'don_gia'      => $unitPrice,
            ];
        }

        return [
            'ok'                 => true,
            'total_product_cost' => $totalProductCost,
            'resolved_items'     => $resolvedItems,
            'variant_ids'        => $variantIds,
        ];
    }

    private function resolveShippingPartner(Request $request): array
    {
        $requestedCode = strtolower(trim((string) ($request->input('ma_doi_tac_van_chuyen') ?? '')));

        $storeRow = DB::table('caidatcuahang')
            ->orderBy('ma_cai_dat')
            ->first(['ma_cai_dat']);

        if (!$storeRow) {
            return [null, null];
        }

        $configuredPartners = DB::table('caidatdoitacvanchuyen')
            ->where('ma_cai_dat', (int) $storeRow->ma_cai_dat)
            ->orderBy('ma_cai_dat_doi_tac')
            ->get(['code_doi_tac', 'ten_doi_tac', 'mo_ta', 'kich_hoat']);

        if ($configuredPartners->isEmpty()) {
            return [null, null];
        }

        $enabledPartners = $configuredPartners->filter(fn ($p) => (bool) $p->kich_hoat)->values();

        if ($requestedCode !== '') {
            $matched = $enabledPartners->first(
                fn ($p) => strtolower((string) $p->code_doi_tac) === $requestedCode
            );

            if (!$matched) {
                return [
                    null,
                    response()->json([
                        'status'  => 'error',
                        'message' => 'Đơn vị vận chuyển bạn chọn hiện không khả dụng hoặc đã tạm ngưng. Vui lòng chọn đơn vị khác.',
                    ], 422),
                ];
            }

            $label = $matched->mo_ta
                ? "{$matched->ten_doi_tac} ({$matched->mo_ta})"
                : (string) $matched->ten_doi_tac;

            return [$label, null];
        }

        if ($enabledPartners->isEmpty()) {
            return [
                null,
                response()->json([
                    'status'  => 'error',
                    'message' => 'Hiện chưa có đối tác vận chuyển nào đang hoạt động. Vui lòng thử lại sau.',
                ], 422),
            ];
        }

        $defaultPartner = $enabledPartners->first();
        $label = $defaultPartner->mo_ta
            ? "{$defaultPartner->ten_doi_tac} ({$defaultPartner->mo_ta})"
            : (string) $defaultPartner->ten_doi_tac;

        return [$label, null];
    }

    private function formatOrderNoteWithShippingPartner(?string $rawNote, ?string $shippingPartnerLabel): ?string
    {
        $cleanNote = trim((string) ($rawNote ?? ''));
        if (!$shippingPartnerLabel) {
            return $cleanNote !== '' ? $cleanNote : null;
        }

        $prefix = "[Vận chuyển: {$shippingPartnerLabel}]";
        if (str_starts_with($cleanNote, '[Vận chuyển:')) {
            return $cleanNote;
        }

        return $cleanNote !== '' ? "{$prefix} {$cleanNote}" : $prefix;
    }

    private function extractShippingPartnerFromNote(?string $note): ?string
    {
        if (!$note) {
            return null;
        }

        if (preg_match('/^\[Vận chuyển:\s*([^\]]+)\]/u', trim($note), $matches)) {
            return trim($matches[1]);
        }

        return null;
    }

    private function calculateShippingFee(int $totalProductCost, array $vipBenefits): int
    {
        if (!empty($vipBenefits['free_shipping'])) {
            return 0;
        }

        $baseShippingFee = 35000;
        $freeShippingThreshold = 3000000;

        $storeConfig = DB::table('caidatcuahang')
            ->orderBy('ma_cai_dat')
            ->first(['phi_van_chuyen_co_ban', 'nguong_mien_phi_van_chuyen']);

        if ($storeConfig) {
            $baseShippingFee = max(0, (int) round((float) $storeConfig->phi_van_chuyen_co_ban));
            $freeShippingThreshold = max(0, (int) round((float) $storeConfig->nguong_mien_phi_van_chuyen));
        }

        if ($freeShippingThreshold > 0 && $totalProductCost >= $freeShippingThreshold) {
            return 0;
        }

        return $baseShippingFee;
    }

    private function applyVoucher(Request $request, int $totalProductCost): array
    {
        $voucherIdInput = $request->filled('ma_giam_gia') ? (int) $request->input('ma_giam_gia') : null;
        $voucherCodeInput = trim((string) ($request->input('code_giam_gia') ?? $request->input('voucher_code') ?? ''));

        if ($voucherIdInput === null && $voucherCodeInput === '') {
            return ['ok' => true, 'ma_giam_gia' => null, 'discount' => 0];
        }

        $query = DB::table('magiamgia');
        if ($voucherIdInput !== null) {
            $query->where('ma_giam_gia', $voucherIdInput);
        } else {
            $query->whereRaw('UPPER(code_giam_gia) = ?', [strtoupper($voucherCodeInput)]);
        }

        $voucher = $query->lockForUpdate()->first();
        if (!$voucher) {
            return ['ok' => false, 'status' => 422, 'message' => 'Mã giảm giá không tồn tại.'];
        }

        if (!(bool) $voucher->kich_hoat) {
            return ['ok' => false, 'status' => 422, 'message' => 'Mã giảm giá đã bị vô hiệu hóa.'];
        }

        $now = now();
        if (!empty($voucher->ngay_bat_dau) && $now->lt(Carbon::parse($voucher->ngay_bat_dau))) {
            return ['ok' => false, 'status' => 422, 'message' => 'Mã giảm giá chưa đến thời gian áp dụng.'];
        }

        if (!empty($voucher->ngay_ket_thuc) && $now->gt(Carbon::parse($voucher->ngay_ket_thuc))) {
            return ['ok' => false, 'status' => 422, 'message' => 'Mã giảm giá đã hết hạn sử dụng.'];
        }

        $minOrderAmount = (int) round((float) ($voucher->gia_tri_toi_thieu ?? 0));
        if ($totalProductCost < $minOrderAmount) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => "Đơn hàng cần tối thiểu {$minOrderAmount}đ để áp dụng mã giảm giá này.",
            ];
        }

        $voucherUpdated = DB::table('magiamgia')
            ->where('ma_giam_gia', $voucher->ma_giam_gia)
            ->whereColumn('so_luong_da_dung', '<', 'so_luong')
            ->increment('so_luong_da_dung', 1);

        if ($voucherUpdated !== 1) {
            return ['ok' => false, 'status' => 409, 'message' => 'Mã giảm giá đã hết lượt sử dụng.'];
        }

        $type = strtoupper((string) ($voucher->loai_giam_gia ?? 'FIXED_AMOUNT'));
        $rawValue = (float) ($voucher->gia_tri_giam ?? 0);

        if ($type === 'PERCENT') {
            $discount = (int) round(($totalProductCost * max(0.0, min(100.0, $rawValue))) / 100);
            if ($voucher->gia_tri_giam_toi_da !== null && (float) $voucher->gia_tri_giam_toi_da > 0) {
                $discount = min($discount, (int) round((float) $voucher->gia_tri_giam_toi_da));
            }
        } else {
            $discount = max(0, (int) round($rawValue));
        }

        return [
            'ok'          => true,
            'ma_giam_gia' => (int) $voucher->ma_giam_gia,
            'discount'    => min($totalProductCost, $discount),
        ];
    }

    private function getVipBenefits(Request $request, int $userId): array
    {
        $default = ['discount_percent' => 0, 'free_shipping' => false, 'tier' => 'STANDARD'];

        try {
            $userServiceUrl = rtrim((string) env('USER_SERVICE_URL', 'http://127.0.0.1:8002'), '/');
            $response = Http::timeout(3)
                ->withToken($request->bearerToken())
                ->get("{$userServiceUrl}/api/users/{$userId}/vip-benefits");

            if ($response->successful()) {
                return [
                    'discount_percent' => (float) ($response->json('discount_percent') ?? 0),
                    'free_shipping'    => (bool) ($response->json('free_shipping') ?? false),
                    'tier'             => $response->json('tier') ?? 'STANDARD',
                ];
            }
        } catch (\Throwable $e) {
            Log::warning('User & Loyalty VIP benefits fallback applied', [
                'user_id' => $userId,
                'error'   => $e->getMessage(),
            ]);
        }

        return $default;
    }

    private function clearPurchasedCartItems(int $userId, array $variantIds): void
    {
        $cart = Cart::where('ma_nguoi_dung', $userId)->first();
        if (!$cart) {
            return;
        }

        DB::table('chitietgiohang')
            ->where('ma_gio_hang', $cart->ma_gio_hang)
            ->whereIn('ma_bien_the', $variantIds)
            ->delete();

        $cart->update(['ngay_cap_nhat' => now()]);
    }

    private function restoreInventoryAndVoucher(Order $order): void
    {
        foreach ($order->items->sortBy('ma_bien_the') as $item) {
            DB::table('bienthesanpham')
                ->where('ma_bien_the', (int) $item->ma_bien_the)
                ->increment('so_luong_kho', (int) $item->so_luong);
        }

        if (!empty($order->ma_giam_gia)) {
            DB::table('magiamgia')
                ->where('ma_giam_gia', (int) $order->ma_giam_gia)
                ->where('so_luong_da_dung', '>', 0)
                ->decrement('so_luong_da_dung', 1);
        }
    }

    private function syncCatalogAfterCheckout(int $orderId, array $items): void
    {
        $catalogUrl = rtrim((string) env('CATALOG_SERVICE_URL', ''), '/');
        if ($catalogUrl === '') {
            return;
        }

        foreach ($items as $item) {
            $variantId = (int) $item['ma_bien_the'];
            $qty = (int) $item['so_luong'];
            $productId = isset($item['ma_san_pham']) ? (int) $item['ma_san_pham'] : null;

            try {
                $adjustRes = Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/inventory/adjust", [
                    'transactionId' => "ORDER-{$orderId}-DEDUCT-V{$variantId}",
                    'variantId'     => $variantId,
                    'quantity'      => $qty,
                    'action'        => 'DEDUCT',
                ]);

                if (!$adjustRes->successful()) {
                    Log::warning('Catalog inventory deduct returned non-2xx', [
                        'order_id'   => $orderId,
                        'variant_id' => $variantId,
                        'action'     => 'DEDUCT',
                        'http_code'  => $adjustRes->status(),
                    ]);
                }

                if (!$productId) {
                    $productId = DB::table('bienthesanpham')
                        ->where('ma_bien_the', $variantId)
                        ->value('ma_san_pham');
                }

                if ($productId) {
                    $metricsRes = Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/products/{$productId}/metrics", [
                        'soldCountDelta' => $qty,
                    ]);

                    if (!$metricsRes->successful()) {
                        Log::warning('Catalog product metrics update returned non-2xx', [
                            'order_id'   => $orderId,
                            'product_id' => $productId,
                            'http_code'  => $metricsRes->status(),
                        ]);
                    }
                }
            } catch (\Throwable $e) {
                Log::warning('Catalog sync after checkout failed', [
                    'order_id'   => $orderId,
                    'variant_id' => $variantId,
                    'error'      => $e->getMessage(),
                ]);
            }
        }
    }

    private function enrichOrdersWithProductInfo($orders): void
    {
        $variantIds = [];
        foreach ($orders as $order) {
            foreach ($order->items ?? [] as $item) {
                if (!empty($item->ma_bien_the)) {
                    $variantIds[] = (int) $item->ma_bien_the;
                }
            }
        }
        $variantIds = array_values(array_unique($variantIds));
        if (empty($variantIds)) {
            return;
        }

        $rows = DB::table('bienthesanpham')
            ->leftJoin('sanpham', 'bienthesanpham.ma_san_pham', '=', 'sanpham.ma_san_pham')
            ->whereIn('bienthesanpham.ma_bien_the', $variantIds)
            ->select(
                'bienthesanpham.ma_bien_the',
                'bienthesanpham.ma_san_pham',
                'bienthesanpham.hinh_anh_bien_the',
                'sanpham.hinh_anh_dai_dien'
            )
            ->get()
            ->keyBy('ma_bien_the');

        foreach ($orders as $order) {
            $shippingPartner = $this->extractShippingPartnerFromNote($order->ghi_chu ?? null);
            if ($shippingPartner) {
                $order->setAttribute('don_vi_van_chuyen', $shippingPartner);
            }

            foreach ($order->items ?? [] as $item) {
                $info = $rows->get((int) $item->ma_bien_the);
                if (!$info) {
                    continue;
                }

                $item->setAttribute('ma_san_pham', (int) $info->ma_san_pham);
                $img = $info->hinh_anh_bien_the ?: $info->hinh_anh_dai_dien;
                if ($img) {
                    $item->setAttribute('hinh_anh', $img);
                }
            }
        }
    }
}
