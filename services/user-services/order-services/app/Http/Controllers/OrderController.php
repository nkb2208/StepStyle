<?php

namespace App\Http\Controllers;

use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Services\IamAuthService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class OrderController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    public function checkout(Request $request)
    {
        // Kết nối với Service 1 (IAM) 
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $request->validate([
            'ma_nguoi_dung'        => 'nullable|integer|min:1',
            'ten_nguoi_nhan'       => 'required|string|max:255',
            'so_dien_thoai_nhan'   => 'required|string|max:20',
            'dia_chi_giao_hang'    => 'required|string',
            'ma_phuong_thuc'       => 'required|integer|min:1',
            'phi_van_chuyen'       => 'nullable|numeric|min:0',
            'tien_giam_gia'        => 'nullable|numeric|min:0',
            'ma_giam_gia'          => 'nullable|integer|min:1',
            'code_giam_gia'        => 'nullable|string|max:50',
            'voucher_code'         => 'nullable|string|max:50',
            'ghi_chu'              => 'nullable|string',
            'items'                => 'required|array|min:1',
            'items.*.ma_bien_the'  => 'required|integer|min:1',
            'items.*.ten_san_pham' => 'nullable|string|max:255',
            'items.*.kich_co'      => 'nullable|string|max:20',
            'items.*.mau_sac'      => 'nullable|string|max:50',
            'items.*.so_luong'     => 'required|integer|min:1',
            'items.*.don_gia'      => 'nullable|numeric|min:0',
        ]);

        // Xác định & kiểm tra quyền sở hữu ma_nguoi_dung
        $ownerUserId = $request->filled('ma_nguoi_dung')
            ? (int) $request->input('ma_nguoi_dung')
            : ($auth['user']['ma_nguoi_dung'] ?? null);

        if ($ownerUserId === null) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể xác định người dùng đặt hàng cho phiên đăng nhập này.',
            ], 403);
        }

        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], $ownerUserId)) {
            return $denied;
        }

        $paymentMethodId = (int) $request->input('ma_phuong_thuc');
        if (Schema::hasTable('phuongthucthanhtoan')) {
            $method = DB::table('phuongthucthanhtoan')
                ->where('ma_phuong_thuc', $paymentMethodId)
                ->first(['ma_phuong_thuc', 'kich_hoat']);

            if (!$method || !(bool) $method->kich_hoat) {
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Phương thức thanh toán không hợp lệ hoặc đã tạm ngưng.',
                ], 422);
            }
        }

        $requestedQuantities = [];
        foreach ($request->input('items', []) as $item) {
            $variantId = (int) $item['ma_bien_the'];
            $qty = (int) $item['so_luong'];
            $requestedQuantities[$variantId] = ($requestedQuantities[$variantId] ?? 0) + $qty;
        }
        ksort($requestedQuantities);

        $rawIdempotencyKey = $request->header('Idempotency-Key');
        $idempotencyKey = is_string($rawIdempotencyKey) ? trim($rawIdempotencyKey) : '';
        $hasIdempotencyCols = Schema::hasColumn('donhang', 'idempotency_key')
            && Schema::hasColumn('donhang', 'request_hash');
        $requestHash = null;

        if ($idempotencyKey !== '') {
            if (strlen($idempotencyKey) < 8 || strlen($idempotencyKey) > 100 || !preg_match('/^[A-Za-z0-9._-]+$/', $idempotencyKey)) {
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Header Idempotency-Key không hợp lệ.',
                ], 422);
            }

            $requestHash = hash('sha256', json_encode([
                'ma_nguoi_dung'      => $ownerUserId,
                'ten_nguoi_nhan'     => trim((string) $request->input('ten_nguoi_nhan')),
                'so_dien_thoai_nhan' => trim((string) $request->input('so_dien_thoai_nhan')),
                'dia_chi_giao_hang'  => trim((string) $request->input('dia_chi_giao_hang')),
                'ma_phuong_thuc'     => $paymentMethodId,
                'ma_giam_gia'        => $request->filled('ma_giam_gia') ? (int) $request->input('ma_giam_gia') : null,
                'code_giam_gia'      => strtoupper(trim((string) ($request->input('code_giam_gia') ?? $request->input('voucher_code') ?? ''))),
                'ghi_chu'            => trim((string) ($request->input('ghi_chu') ?? '')),
                'items'              => $requestedQuantities,
            ], JSON_UNESCAPED_UNICODE));

            if ($hasIdempotencyCols) {
                $existingOrder = Order::with(['items', 'payment'])
                    ->where('ma_nguoi_dung', $ownerUserId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existingOrder) {
                    return $this->respondExistingIdempotentOrder($existingOrder, $requestHash);
                }
            }
        }

        // Lấy quyền lợi VIP từ Service 2 (User & Loyalty) 
        $vipBenefits = $this->getVipBenefits($request, $ownerUserId);

        DB::beginTransaction();

        try {
            if ($idempotencyKey !== '' && $hasIdempotencyCols) {
                $lockedExisting = Order::with(['items', 'payment'])
                    ->where('ma_nguoi_dung', $ownerUserId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();

                if ($lockedExisting) {
                    DB::rollBack();
                    return $this->respondExistingIdempotentOrder($lockedExisting, $requestHash);
                }
            }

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
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => "Biến thể sản phẩm #{$variantId} không tồn tại.",
                    ], 422);
                }

                if (strtoupper((string) $variant->trang_thai) !== 'ACTIVE') {
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => "Sản phẩm '{$variant->ten_san_pham}' hiện đã ngừng kinh doanh.",
                    ], 422);
                }

                $basePrice = (int) round((float) $variant->gia_goc);
                $promoPrice = $variant->gia_khuyen_mai !== null
                    ? (int) round((float) $variant->gia_khuyen_mai)
                    : null;
                $unitPrice = ($promoPrice !== null && $promoPrice > 0 && $promoPrice < $basePrice)
                    ? $promoPrice
                    : $basePrice;

                $affected = DB::table('bienthesanpham')
                    ->where('ma_bien_the', $variantId)
                    ->where('so_luong_kho', '>=', $qty)
                    ->decrement('so_luong_kho', $qty);

                if ($affected !== 1) {
                    DB::rollBack();

                    if ($idempotencyKey !== '' && $hasIdempotencyCols) {
                        $concurrentOrder = Order::with(['items', 'payment'])
                            ->where('ma_nguoi_dung', $ownerUserId)
                            ->where('idempotency_key', $idempotencyKey)
                            ->first();
                        if ($concurrentOrder) {
                            return $this->respondExistingIdempotentOrder($concurrentOrder, $requestHash);
                        }
                    }

                    return response()->json([
                        'status'  => 'error',
                        'message' => "Sản phẩm '{$variant->ten_san_pham}' (size {$variant->kich_co}, màu {$variant->mau_sac}) không đủ tồn kho (còn {$variant->so_luong_kho}, yêu cầu {$qty}).",
                    ], 409);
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

           
            $shipCost = $this->calculateShippingFee($totalProductCost, $vipBenefits);

            // Tiền giảm giá VIP tính từ Service 2
            $vipPercent = max(0.0, min(100.0, (float) ($vipBenefits['discount_percent'] ?? 0)));
            $vipDiscountAmount = (int) round(($totalProductCost * $vipPercent) / 100);

            
            $voucherResult = $this->applyVoucherFromDatabase($request, $totalProductCost);
            if (!$voucherResult['ok']) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => $voucherResult['message'],
                ], $voucherResult['status']);
            }

            $appliedVoucherId = $voucherResult['ma_giam_gia'];
            $voucherDiscountAmount = $voucherResult['discount'];

            $saleCost = min($totalProductCost, max(0, $vipDiscountAmount + $voucherDiscountAmount));
            $totalCost = $totalProductCost - $saleCost + $shipCost;

            $orderData = [
                'ma_nguoi_dung'       => $ownerUserId,
                'ten_nguoi_nhan'      => $request->ten_nguoi_nhan,
                'so_dien_thoai_nhan'  => $request->so_dien_thoai_nhan,
                'dia_chi_giao_hang'   => $request->dia_chi_giao_hang,
                'tong_tien_hang'      => $totalProductCost,
                'tien_giam_gia'       => $saleCost,
                'phi_van_chuyen'      => $shipCost,
                'tong_thanh_toan'     => $totalCost,
                'trang_thai_don_hang' => 'PENDING',
                'ma_giam_gia'         => $appliedVoucherId,
                'ghi_chu'             => $request->ghi_chu,
                'ngay_dat'            => now(),
                'ngay_cap_nhat'       => now(),
            ];
            if ($idempotencyKey !== '' && $hasIdempotencyCols) {
                $orderData['idempotency_key'] = $idempotencyKey;
                $orderData['request_hash'] = $requestHash;
            }
            $order = Order::create($orderData);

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
                'so_tien'               => $totalCost,
                'trang_thai_thanh_toan' => 'PENDING',
                'ngay_tao'              => now(),
            ]);

            $cart = Cart::where('ma_nguoi_dung', $ownerUserId)->first();
            if ($cart) {
                CartItem::where('ma_gio_hang', $cart->ma_gio_hang)
                    ->whereIn('ma_bien_the', $variantIds)
                    ->delete();
                $cart->update(['ngay_cap_nhat' => now()]);
            }

            DB::commit();

            // Kết nối với Service 3 (Catalog & Search) 
            $this->syncCatalogAfterCheckout($order->ma_don_hang, $resolvedItems);

            return response()->json([
                'message' => 'Dat hang thanh cong',
                'data'    => $order->load(['items', 'payment']),
            ], 200);
        } catch (\Throwable $e) {
            DB::rollBack();

            $errMsg = strtolower($e->getMessage());
            $isDuplicate = (string) $e->getCode() === '23000'
                || str_contains($errMsg, 'duplicate entry')
                || str_contains($errMsg, 'unique constraint failed');

            if ($isDuplicate && $idempotencyKey !== '' && $hasIdempotencyCols) {
                $existingAfterRace = Order::with(['items', 'payment'])
                    ->where('ma_nguoi_dung', $ownerUserId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existingAfterRace) {
                    return $this->respondExistingIdempotentOrder($existingAfterRace, $requestHash);
                }
            }

            Log::error('Checkout failed', [
                'user_id' => $ownerUserId,
                'error'   => $e->getMessage(),
            ]);

            return response()->json([
                'status'  => 'error',
                'message' => 'Co loi xay ra trong qua trinh dat hang',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    private function respondExistingIdempotentOrder(Order $existingOrder, string $requestHash)
    {
        $storedHash = (string) ($existingOrder->request_hash ?? '');
        if ($storedHash !== '' && !hash_equals($storedHash, $requestHash)) {
            return response()->json([
                'status'  => 'error',
                'code'    => 'IDEMPOTENCY_KEY_CONFLICT',
                'message' => 'Idempotency-Key đã được sử dụng cho một đơn hàng khác nội dung.',
            ], 409);
        }

        return response()->json([
            'message'           => 'Dat hang thanh cong',
            'idempotent_replay' => true,
            'data'              => $existingOrder->load(['items', 'payment']),
        ], 200);
    }

    private function calculateShippingFee(int $totalProductCost, array $vipBenefits): int
    {
        if (!empty($vipBenefits['free_shipping'])) {
            return 0;
        }

        $baseShippingFee = 35000;
        $freeShippingThreshold = 500000;

        if (Schema::hasTable('caidatcuahang')) {
            $storeConfig = DB::table('caidatcuahang')
                ->first(['phi_van_chuyen_co_ban', 'nguong_mien_phi_van_chuyen']);

            if ($storeConfig) {
                $baseShippingFee = max(0, (int) round((float) $storeConfig->phi_van_chuyen_co_ban));
                $freeShippingThreshold = max(0, (int) round((float) $storeConfig->nguong_mien_phi_van_chuyen));
            }
        }

        if ($freeShippingThreshold > 0 && $totalProductCost >= $freeShippingThreshold) {
            return 0;
        }

        return $baseShippingFee;
    }

    private function applyVoucherFromDatabase(Request $request, int $totalProductCost): array
    {
        $voucherIdInput = $request->filled('ma_giam_gia') ? (int) $request->input('ma_giam_gia') : null;
        $voucherCodeInput = trim((string) ($request->input('code_giam_gia') ?? $request->input('voucher_code') ?? ''));

        if ($voucherIdInput === null && $voucherCodeInput === '') {
            return ['ok' => true, 'ma_giam_gia' => null, 'discount' => 0];
        }

        if (!Schema::hasTable('magiamgia')) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => 'Hệ thống chưa hỗ trợ áp dụng mã giảm giá.',
            ];
        }

        $query = DB::table('magiamgia');
        if ($voucherIdInput !== null) {
            $query->where('ma_giam_gia', $voucherIdInput);
        } else {
            $query->whereRaw('UPPER(code_giam_gia) = ?', [strtoupper($voucherCodeInput)]);
        }

        $voucher = $query->lockForUpdate()->first();
        if (!$voucher) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => 'Mã giảm giá không tồn tại.',
            ];
        }

        if (!(bool) $voucher->kich_hoat) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => 'Mã giảm giá đã bị vô hiệu hóa.',
            ];
        }

        $now = now();
        if (!empty($voucher->ngay_bat_dau) && $now->lt(Carbon::parse($voucher->ngay_bat_dau))) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => 'Mã giảm giá chưa đến thời gian áp dụng.',
            ];
        }

        if (!empty($voucher->ngay_ket_thuc) && $now->gt(Carbon::parse($voucher->ngay_ket_thuc))) {
            return [
                'ok'      => false,
                'status'  => 422,
                'message' => 'Mã giảm giá đã hết hạn sử dụng.',
            ];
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
            return [
                'ok'      => false,
                'status'  => 409,
                'message' => 'Mã giảm giá đã hết lượt sử dụng.',
            ];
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

    // Kết nối với Service 2 (User & Loyalty)
    private function getVipBenefits(Request $request, $userId): array
    {
        try {
            $userServiceUrl = rtrim((string) env('USER_SERVICE_URL', 'http://127.0.0.1:8002'), '/');
            $token = $request->bearerToken();

            $response = Http::timeout(3)
                ->withToken($token)
                ->get("{$userServiceUrl}/api/users/{$userId}/vip-benefits");

            if ($response->successful()) {
                return [
                    'discount_percent' => (float) ($response->json('discount_percent') ?? 0),
                    'free_shipping'    => (bool) ($response->json('free_shipping') ?? false),
                    'tier'             => $response->json('tier') ?? 'STANDARD',
                ];
            }
        } catch (\Throwable $e) {
            return ['discount_percent' => 0, 'free_shipping' => false, 'tier' => 'STANDARD'];
        }

        return ['discount_percent' => 0, 'free_shipping' => false, 'tier' => 'STANDARD'];
    }

    // Kết nối với Service 3 (Catalog & Search) 
    private function syncCatalogAfterCheckout($orderId, array $items): void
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
                Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/inventory/adjust", [
                    'transactionId' => "ORDER-{$orderId}-DEDUCT-V{$variantId}",
                    'variantId'     => $variantId,
                    'quantity'      => $qty,
                    'action'        => 'DEDUCT',
                ]);

                if (!$productId) {
                    $productId = DB::table('bienthesanpham')
                        ->where('ma_bien_the', $variantId)
                        ->value('ma_san_pham');
                }

                if ($productId) {
                    Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/products/{$productId}/metrics", [
                        'soldCountDelta' => $qty,
                    ]);
                }
            } catch (\Throwable $e) {

            }
        }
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
                Http::timeout(2)->post("{$catalogUrl}/api/v1/internal/inventory/adjust", [
                    'transactionId' => "ORDER-{$order->ma_don_hang}-RELEASE-V{$variantId}",
                    'variantId'     => $variantId,
                    'quantity'      => $qty,
                    'action'        => 'RELEASE',
                ]);
            } catch (\Throwable $e) {

            }
        }
    }

    public function getMyOrders(Request $request)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $targetUserId = $auth['user']['ma_nguoi_dung'] ?? null;
        if ($targetUserId === null) {
            return response()->json([
                'data' => [],
            ], 200);
        }

        $orders = Order::with(['items', 'payment'])
            ->where('ma_nguoi_dung', (int) $targetUserId)
            ->orderBy('ngay_dat', 'desc')
            ->get();

        $this->enrichOrdersWithProductInfo($orders);

        return response()->json([
            'data' => $orders,
        ], 200);
    }

    public function getOrders(Request $request, $userID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        if (!is_numeric($userID) || (int) $userID <= 0) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Mã người dùng không hợp lệ.',
            ], 422);
        }

        $targetUserId = (int) $userID;
        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], $targetUserId)) {
            return $denied;
        }

        $orders = Order::with(['items', 'payment'])
            ->where('ma_nguoi_dung', $targetUserId)
            ->orderBy('ngay_dat', 'desc')
            ->get();

        $this->enrichOrdersWithProductInfo($orders);

        return response()->json([
            'data' => $orders,
        ], 200);
    }

    public function getOrderDetail(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $order = Order::with(['items', 'payment'])->find($orderID);
        if (!$order) {
            return response()->json([
                'message' => 'Khong tim thay don hang',
            ], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
            return $denied;
        }

        $this->enrichOrdersWithProductInfo(collect([$order]));

        return response()->json([
            'data' => $order,
        ], 200);
    }

    public function confirmReceived(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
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

            if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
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

            if ($order->payment && $order->payment->trang_thai_thanh_toan !== 'SUCCESS') {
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

    private function enrichOrdersWithProductInfo($orders): void
    {
        if (!Schema::hasTable('bienthesanpham') || !Schema::hasTable('sanpham')) {
            return;
        }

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

        $hasVariantImg = Schema::hasColumn('bienthesanpham', 'hinh_anh_bien_the');
        $hasProductImg = Schema::hasColumn('sanpham', 'hinh_anh_dai_dien');

        $selectCols = [
            'bienthesanpham.ma_bien_the',
            'bienthesanpham.ma_san_pham',
        ];
        if ($hasVariantImg) {
            $selectCols[] = 'bienthesanpham.hinh_anh_bien_the';
        }
        if ($hasProductImg) {
            $selectCols[] = 'sanpham.hinh_anh_dai_dien';
        }

        $rows = DB::table('bienthesanpham')
            ->leftJoin('sanpham', 'bienthesanpham.ma_san_pham', '=', 'sanpham.ma_san_pham')
            ->whereIn('bienthesanpham.ma_bien_the', $variantIds)
            ->select($selectCols)
            ->get()
            ->keyBy('ma_bien_the');

        foreach ($orders as $order) {
            foreach ($order->items ?? [] as $item) {
                $info = $rows->get((int) $item->ma_bien_the);
                if ($info) {
                    $item->setAttribute('ma_san_pham', (int) $info->ma_san_pham);
                    $img = ($hasVariantImg ? ($info->hinh_anh_bien_the ?? null) : null)
                        ?: ($hasProductImg ? ($info->hinh_anh_dai_dien ?? null) : null);
                    if ($img) {
                        $item->setAttribute('hinh_anh', $img);
                    }
                }
            }
        }
    }

    public function cancelOrder(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $cancelledOrder = null;

        DB::beginTransaction();

        try {
            
            $order = Order::with('items')
                ->where('ma_don_hang', $orderID)
                ->lockForUpdate()
                ->first();

            if (!$order) {
                DB::rollBack();
                return response()->json([
                    'message' => 'Khong tim thay don hang',
                ], 404);
            }

            if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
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

            
            $sortedItems = $order->items->sortBy('ma_bien_the');
            foreach ($sortedItems as $item) {
                DB::table('bienthesanpham')
                    ->where('ma_bien_the', (int) $item->ma_bien_the)
                    ->increment('so_luong_kho', (int) $item->so_luong);
            }

            if (!empty($order->ma_giam_gia) && Schema::hasTable('magiamgia')) {
                DB::table('magiamgia')
                    ->where('ma_giam_gia', (int) $order->ma_giam_gia)
                    ->where('so_luong_da_dung', '>', 0)
                    ->decrement('so_luong_da_dung', 1);
            }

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

       
        self::notifyCatalogReleaseInventory($cancelledOrder);

        return response()->json([
            'message' => 'Huy don hang thanh cong',
            'data'    => $cancelledOrder,
        ], 200);
    }

    public function verifyPurchase(Request $request, $orderID)
    {
        $configuredKey = env('INTERNAL_API_KEY');
        if (!empty($configuredKey) && $request->header('X-Internal-Api-Key') !== $configuredKey) {
            return response()->json([
                'eligible'    => false,
                'reason_code' => 'UNAUTHORIZED_INTERNAL_CALL',
                'message'     => 'Internal API key không hợp lệ.',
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

        $variantIds = $itemRows
            ->pluck('ma_bien_the')
            ->filter(fn ($v) => $v !== null)
            ->map(fn ($v) => (int) $v)
            ->unique()
            ->values()
            ->all();

        $productIds = $itemRows
            ->pluck('ma_san_pham')
            ->filter(fn ($v) => $v !== null)
            ->map(fn ($v) => (int) $v)
            ->unique()
            ->values()
            ->all();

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
}
