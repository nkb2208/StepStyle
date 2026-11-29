<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Services\IamAuthService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AdminOrderController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    // Admin
    public function getAllOrders(Request $request)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        if ($denied = $this->iamAuth->authorizeStaff($auth['user'])) {
            return $denied;
        }

        $query = Order::with(['items', 'payment'])->orderBy('ngay_dat', 'desc');

        if ($request->filled('status')) {
            $query->where('trang_thai_don_hang', $request->input('status'));
        }

        return response()->json([
            'status' => 'success',
            'data'   => $query->get(),
        ], 200);
    }

    public function updateOrderStatus(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        if ($denied = $this->iamAuth->authorizeStaff($auth['user'])) {
            return $denied;
        }

        $request->validate([
            'trang_thai_don_hang' => 'required|in:PENDING,PROCESSING,SHIPPED,DELIVERED,CANCELLED',
        ]);

        $newStatus = (string) $request->input('trang_thai_don_hang');
        $shouldReleaseCatalog = false;
        $updatedOrder = null;

        DB::beginTransaction();

        try {
            $order = Order::with(['items', 'payment'])
                ->where('ma_don_hang', $orderID)
                ->lockForUpdate()
                ->first();

            if (!$order) {
                DB::rollBack();
                return response()->json([
                    'message' => 'Khong tim thay don hang',
                ], 404);
            }

            $previousStatus = (string) $order->trang_thai_don_hang;

            if ($previousStatus === 'CANCELLED' && $newStatus !== 'CANCELLED') {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Không thể thay đổi trạng thái của đơn hàng đã hủy.',
                ], 409);
            }

            if ($newStatus === 'CANCELLED') {
                $affected = DB::table('donhang')
                    ->where('ma_don_hang', $order->ma_don_hang)
                    ->where('trang_thai_don_hang', '!=', 'CANCELLED')
                    ->update([
                        'trang_thai_don_hang' => 'CANCELLED',
                        'ngay_cap_nhat'       => now(),
                    ]);

                if ($affected === 1) {
                    foreach ($order->items->sortBy('ma_bien_the') as $item) {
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

                    $shouldReleaseCatalog = true;
                }
            } else {
                $order->update([
                    'trang_thai_don_hang' => $newStatus,
                    'ngay_cap_nhat'       => now(),
                ]);

                if ($newStatus === 'DELIVERED' && $order->payment && $order->payment->trang_thai_thanh_toan !== 'SUCCESS') {
                    $order->payment->update([
                        'trang_thai_thanh_toan' => 'SUCCESS',
                        'ngay_thanh_toan'       => now(),
                    ]);
                }
            }

            DB::commit();

            $updatedOrder = $order->fresh(['items', 'payment']);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể cập nhật trạng thái đơn hàng.',
            ], 500);
        }

        if ($shouldReleaseCatalog && $updatedOrder) {
            OrderController::notifyCatalogReleaseInventory($updatedOrder);
        }

        return response()->json([
            'message' => 'Cap nhat trang thai don hang thanh cong',
            'data'    => $updatedOrder,
        ], 200);
    }

    public function updatePaymentStatus(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        if ($denied = $this->iamAuth->authorizeStaff($auth['user'])) {
            return $denied;
        }

        $request->validate([
            'trang_thai_thanh_toan'   => 'required|in:PENDING,SUCCESS,FAILED,REFUNDED',
            'ma_giao_dich_thanh_cong' => 'nullable|string|max:100',
            'ma_giao_dich_cong'       => 'nullable|string|max:100',
        ]);

        $payment = Payment::where('ma_don_hang', $orderID)->first();
        if (!$payment) {
            return response()->json([
                'message' => 'Khong tim thay thong tin thanh toan cua don hang nay',
            ], 404);
        }

        $transactionId = $request->input('ma_giao_dich_cong')
            ?? $request->input('ma_giao_dich_thanh_cong')
            ?? PaymentController::readPaymentTransactionId($payment);

        $updatePayload = [
            'trang_thai_thanh_toan' => $request->input('trang_thai_thanh_toan'),
            'ngay_thanh_toan'       => $request->input('trang_thai_thanh_toan') === 'SUCCESS'
                ? now()
                : $payment->ngay_thanh_toan,
        ];

        PaymentController::assignPaymentTransactionColumns($updatePayload, $transactionId);
        $payment->update($updatePayload);

        return response()->json([
            'message' => 'Cap nhat thanh toan thanh cong',
            'data'    => $payment->fresh(),
        ], 200);
    }
}
