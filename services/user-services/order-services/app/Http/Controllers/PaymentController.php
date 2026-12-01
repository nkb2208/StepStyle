<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Services\IamAuthService;
use Illuminate\Http\Request;

class PaymentController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    /**
     * Truy vấn trạng thái thanh toán của đơn hàng (COD).
     */
    public function getPaymentStatus(Request $request, $orderID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $order = Order::with('payment')->find($orderID);
        if (!$order) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Không tìm thấy đơn hàng.',
            ], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($authUser, (int) $order->ma_nguoi_dung)) {
            return $denied;
        }

        $payment = $order->payment;

        return response()->json([
            'status' => 'success',
            'data'   => [
                'ma_don_hang'           => (int) $order->ma_don_hang,
                'trang_thai_don_hang'   => $order->trang_thai_don_hang,
                'tong_thanh_toan'       => (int) round((float) $order->tong_thanh_toan),
                'trang_thai_thanh_toan' => $payment?->trang_thai_thanh_toan ?? 'PENDING',
                'ma_giao_dich'          => $payment?->ma_giao_dich_cong,
                'ngay_thanh_toan'       => $payment?->ngay_thanh_toan,
                'payment'               => $payment,
            ],
        ], 200);
    }
}
