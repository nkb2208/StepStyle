<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Services\IamAuthService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class PaymentController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    public function getPaymentStatus(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $order = Order::with('payment')->find($orderID);
        if (!$order) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Không tìm thấy đơn hàng.',
            ], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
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
                'ma_giao_dich'          => self::readPaymentTransactionId($payment),
                'ngay_thanh_toan'       => $payment?->ngay_thanh_toan,
                'payment'               => $payment,
            ],
        ], 200);
    }

    public function payment_momo(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $order = Order::with('payment')->find($orderID);
        if (!$order) {
            return response()->json([
                'message' => 'Khong tim thay don hang',
            ], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
            return $denied;
        }

        if ($order->trang_thai_don_hang === 'CANCELLED') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể thanh toán cho đơn hàng đã bị hủy.',
            ], 409);
        }

        if ($order->payment && $order->payment->trang_thai_thanh_toan === 'SUCCESS') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Đơn hàng này đã được thanh toán thành công trước đó.',
            ], 409);
        }

        $amountInt = (int) round((float) $order->tong_thanh_toan);
        if ($amountInt <= 0) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Số tiền thanh toán của đơn hàng không hợp lệ.',
            ], 422);
        }

        $orderServiceUrl = rtrim((string) (env('ORDER_SERVICE_URL') ?: 'http://127.0.0.1:8000'), '/');
        $endpoint = env('MOMO_ENDPOINT') ?: 'https://test-payment.momo.vn/v2/gateway/api/create';
        $partnerCode = env('MOMO_PARTNER_CODE') ?: 'MOMOBKUN20180529';
        $accessKey = env('MOMO_ACCESS_KEY') ?: 'klm05TvNBzhg7h7j';
        $secretKey = env('MOMO_SECRET_KEY') ?: 'at67qH6mk8w5Y1nAyMoYKMWACiEi2bsa';

        $orderInfo = 'Thanh toan don hang #' . $order->ma_don_hang;
        $amount = (string) $amountInt;
        $momoOrderId = $order->ma_don_hang . '_' . time();
        $redirectUrl = "{$orderServiceUrl}/api/payments/momo/callback";
        $ipnUrl = "{$orderServiceUrl}/api/payments/momo/ipn";
        $extraData = '';
        $requestId = $momoOrderId;
        $requestType = $request->input('requestType', 'captureWallet');

        try {
            $rawHash = "accessKey={$accessKey}"
                . "&amount={$amount}"
                . "&extraData={$extraData}"
                . "&ipnUrl={$ipnUrl}"
                . "&orderId={$momoOrderId}"
                . "&orderInfo={$orderInfo}"
                . "&partnerCode={$partnerCode}"
                . "&redirectUrl={$redirectUrl}"
                . "&requestId={$requestId}"
                . "&requestType={$requestType}";
            $signature = hash_hmac('sha256', $rawHash, $secretKey);

            $response = Http::timeout(10)->withoutVerifying()->post($endpoint, [
                'partnerCode' => $partnerCode,
                'partnerName' => 'StepStyle Store',
                'storeId'     => 'StepStyle',
                'requestId'   => $requestId,
                'amount'      => $amountInt,
                'orderId'     => $momoOrderId,
                'orderInfo'   => $orderInfo,
                'redirectUrl' => $redirectUrl,
                'ipnUrl'      => $ipnUrl,
                'lang'        => 'vi',
                'extraData'   => $extraData,
                'requestType' => $requestType,
                'signature'   => $signature,
            ]);

            $result = $response->json();

            if (isset($result['payUrl'])) {
                return response()->json([
                    'status' => 'success',
                    'payUrl' => $result['payUrl'],
                ], 200);
            }

            return response()->json([
                'status'  => 'error',
                'message' => $result['message'] ?? 'Cổng MoMo chính thức từ chối kết nối (Mã phản hồi HTTP: ' . $response->status() . '). Vui lòng kiểm tra tài khoản MoMo Business và IP Whitelist.',
                'detail'  => $result ?? $response->body(),
            ], 400);
        } catch (\Throwable $e) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Lỗi kết nối đến cổng thanh toán MoMo: ' . $e->getMessage(),
            ], 500);
        }
    }

    public function momoIpn(Request $request)
    {
        $verification = $this->processMomoVerification($request->all());

        return response()->json([
            'status'      => $verification['ok'] ? 'success' : 'error',
            'code'        => $verification['code'],
            'resultCode'  => $verification['ok'] ? 0 : 1,
            'message'     => $verification['message'],
            'order_id'    => $verification['order_id'] ?? null,
            'payment'     => $verification['payment_status'] ?? null,
        ], $verification['http']);
    }

    public function momoCallback(Request $request)
    {
        $verification = $this->processMomoVerification($request->query());

        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/');
        $query = http_build_query(array_filter([
            'gateway'       => 'momo',
            'orderId'       => $verification['order_id'] ?? null,
            'paymentStatus' => $verification['redirect_status'],
            'code'          => $verification['code'],
        ], fn ($v) => $v !== null && $v !== ''));

        return redirect()->away("{$frontendUrl}/order?{$query}");
    }

    private function processMomoVerification(array $data): array
    {
        $requiredFields = [
            'partnerCode',
            'orderId',
            'requestId',
            'amount',
            'orderInfo',
            'orderType',
            'transId',
            'resultCode',
            'message',
            'payType',
            'responseTime',
            'signature',
        ];

        foreach ($requiredFields as $field) {
            if (!array_key_exists($field, $data) || $data[$field] === null || $data[$field] === '') {
                return [
                    'ok'              => false,
                    'http'            => 400,
                    'code'            => 'MISSING_PARAMETERS',
                    'redirect_status' => 'invalid',
                    'message'         => "Thiếu tham số bắt buộc từ MoMo: {$field}.",
                ];
            }
        }

        $configuredPartnerCode = env('MOMO_PARTNER_CODE') ?: 'MOMOBKUN20180529';
        $accessKey = env('MOMO_ACCESS_KEY') ?: 'klm05TvNBzhg7h7j';
        $secretKey = env('MOMO_SECRET_KEY') ?: 'at67qH6mk8w5Y1nAyMoYKMWACiEi2bsa';

        if ((string) $data['partnerCode'] !== (string) $configuredPartnerCode) {
            return [
                'ok'              => false,
                'http'            => 400,
                'code'            => 'INVALID_PARTNER_CODE',
                'redirect_status' => 'invalid',
                'message'         => 'PartnerCode MoMo không khớp.',
            ];
        }

        $extraData = (string) ($data['extraData'] ?? '');
        $rawHash = "accessKey={$accessKey}"
            . "&amount={$data['amount']}"
            . "&extraData={$extraData}"
            . "&message={$data['message']}"
            . "&orderId={$data['orderId']}"
            . "&orderInfo={$data['orderInfo']}"
            . "&orderType={$data['orderType']}"
            . "&partnerCode={$data['partnerCode']}"
            . "&payType={$data['payType']}"
            . "&requestId={$data['requestId']}"
            . "&responseTime={$data['responseTime']}"
            . "&resultCode={$data['resultCode']}"
            . "&transId={$data['transId']}";

        $expectedSignature = hash_hmac('sha256', $rawHash, $secretKey);
        if (!hash_equals($expectedSignature, (string) $data['signature'])) {
            Log::warning('MoMo callback/IPN signature verification failed', [
                'orderId' => $data['orderId'],
            ]);

            return [
                'ok'              => false,
                'http'            => 400,
                'code'            => 'INVALID_SIGNATURE',
                'redirect_status' => 'invalid',
                'message'         => 'Chữ ký xác thực MoMo không hợp lệ.',
            ];
        }

        if (!preg_match('/^(\d+)(?:_\d+)?$/', (string) $data['orderId'], $matches)) {
            return [
                'ok'              => false,
                'http'            => 400,
                'code'            => 'INVALID_ORDER_ID',
                'redirect_status' => 'invalid',
                'message'         => 'Mã đơn hàng MoMo không đúng định dạng.',
            ];
        }

        if (!is_numeric($data['amount'])) {
            return [
                'ok'              => false,
                'http'            => 400,
                'code'            => 'INVALID_AMOUNT',
                'redirect_status' => 'invalid',
                'message'         => 'Số tiền giao dịch MoMo không hợp lệ.',
            ];
        }

        $orderId = (int) $matches[1];
        $paidAmount = (int) $data['amount'];
        $transId = trim((string) $data['transId']);
        $resultCode = (int) $data['resultCode'];

        return DB::transaction(function () use ($orderId, $paidAmount, $transId, $resultCode) {
            $order = Order::where('ma_don_hang', $orderId)->lockForUpdate()->first();
            if (!$order) {
                return [
                    'ok'              => false,
                    'http'            => 404,
                    'code'            => 'ORDER_NOT_FOUND',
                    'order_id'        => $orderId,
                    'redirect_status' => 'failed',
                    'message'         => 'Không tìm thấy đơn hàng.',
                ];
            }

            $payment = Payment::where('ma_don_hang', $order->ma_don_hang)->lockForUpdate()->first();
            if (!$payment) {
                return [
                    'ok'              => false,
                    'http'            => 404,
                    'code'            => 'PAYMENT_NOT_FOUND',
                    'order_id'        => $orderId,
                    'redirect_status' => 'failed',
                    'message'         => 'Không tìm thấy bản ghi thanh toán của đơn hàng.',
                ];
            }

            $expectedAmount = (int) round((float) $order->tong_thanh_toan);
            if ($paidAmount !== $expectedAmount) {
                Log::warning('MoMo amount mismatch', [
                    'order_id'        => $orderId,
                    'expected_amount' => $expectedAmount,
                    'received_amount' => $paidAmount,
                ]);

                return [
                    'ok'              => false,
                    'http'            => 400,
                    'code'            => 'INVALID_AMOUNT',
                    'order_id'        => $orderId,
                    'redirect_status' => 'invalid',
                    'message'         => 'Số tiền thanh toán không khớp với giá trị đơn hàng.',
                ];
            }

            if ($this->isTransactionIdUsedByAnotherOrder($transId, (int) $order->ma_don_hang)) {
                return [
                    'ok'              => false,
                    'http'            => 409,
                    'code'            => 'DUPLICATE_TRANSACTION',
                    'order_id'        => $orderId,
                    'redirect_status' => 'invalid',
                    'message'         => 'Mã giao dịch MoMo đã được sử dụng cho đơn hàng khác.',
                ];
            }

            if ($payment->trang_thai_thanh_toan === 'SUCCESS') {
                return [
                    'ok'              => true,
                    'http'            => 200,
                    'code'            => 'ALREADY_CONFIRMED',
                    'order_id'        => $orderId,
                    'payment_status'  => 'SUCCESS',
                    'redirect_status' => 'success',
                    'message'         => 'Đơn hàng đã được xác nhận thanh toán trước đó.',
                ];
            }

            if ($order->trang_thai_don_hang === 'CANCELLED') {
                return [
                    'ok'              => false,
                    'http'            => 409,
                    'code'            => 'ORDER_CANCELLED',
                    'order_id'        => $orderId,
                    'payment_status'  => $payment->trang_thai_thanh_toan,
                    'redirect_status' => 'failed',
                    'message'         => 'Đơn hàng đã bị hủy, không thể xác nhận thanh toán.',
                ];
            }

            if ($resultCode === 0) {
                $updateData = [
                    'trang_thai_thanh_toan' => 'SUCCESS',
                    'ngay_thanh_toan'       => now(),
                ];
                self::assignPaymentTransactionColumns($updateData, $transId);
                $payment->update($updateData);

                return [
                    'ok'              => true,
                    'http'            => 200,
                    'code'            => 'PAYMENT_CONFIRMED',
                    'order_id'        => $orderId,
                    'payment_status'  => 'SUCCESS',
                    'redirect_status' => 'success',
                    'message'         => 'Xác nhận thanh toán MoMo thành công.',
                ];
            }

            $updateData = [
                'trang_thai_thanh_toan' => 'FAILED',
            ];
            self::assignPaymentTransactionColumns($updateData, $transId);
            $payment->update($updateData);

            return [
                'ok'              => true,
                'http'            => 200,
                'code'            => 'PAYMENT_FAILED',
                'order_id'        => $orderId,
                'payment_status'  => 'FAILED',
                'redirect_status' => 'failed',
                'message'         => 'Giao dịch MoMo không thành công.',
            ];
        });
    }

    public function payment_vnpay(Request $request, $orderID)
    {
        $auth = $this->iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return $this->iamAuth->errorResponse($auth);
        }

        $order = Order::with('payment')->find($orderID);
        if (!$order) {
            return response()->json(['message' => 'Không tìm thấy đơn hàng'], 404);
        }

        if ($denied = $this->iamAuth->authorizeOwner($auth['user'], (int) $order->ma_nguoi_dung)) {
            return $denied;
        }

        if ($order->trang_thai_don_hang === 'CANCELLED') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể thanh toán cho đơn hàng đã bị hủy.',
            ], 409);
        }

        if ($order->payment && $order->payment->trang_thai_thanh_toan === 'SUCCESS') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Đơn hàng này đã được thanh toán thành công trước đó.',
            ], 409);
        }

        $amount = (int) round((float) $order->tong_thanh_toan);
        if ($amount <= 0) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Số tiền thanh toán của đơn hàng không hợp lệ.',
            ], 422);
        }

        date_default_timezone_set('Asia/Ho_Chi_Minh');

        $orderServiceUrl = rtrim((string) (env('ORDER_SERVICE_URL') ?: 'http://127.0.0.1:8000'), '/');
        $vnp_TmnCode = env('VNPAY_TMN_CODE') ?: 'H0FXLGFO';
        $vnp_HashSecret = env('VNPAY_HASH_SECRET') ?: 'IJVDDNUKRJBYDUZUQPYVQCJEIBMTNRRU';
        $vnp_Url = env('VNPAY_URL') ?: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
        $vnp_Returnurl = "{$orderServiceUrl}/api/payments/vnpay/callback";

        $vnp_TxnRef = $order->ma_don_hang . '_' . time();
        $startTime = date('YmdHis');
        $expire = date('YmdHis', strtotime('+15 minutes', strtotime($startTime)));

        $vnp_OrderInfo = 'Thanh toan don hang StepStyle ' . $order->ma_don_hang;
        $vnp_OrderType = 'billpayment';
        $vnp_Amount = $amount * 100;
        $vnp_Locale = 'vn';
        $vnp_IpAddr = $request->ip() ?? '127.0.0.1';

        $inputData = [
            'vnp_Version'    => '2.1.0',
            'vnp_TmnCode'    => $vnp_TmnCode,
            'vnp_Amount'     => $vnp_Amount,
            'vnp_Command'    => 'pay',
            'vnp_CreateDate' => $startTime,
            'vnp_CurrCode'   => 'VND',
            'vnp_IpAddr'     => $vnp_IpAddr,
            'vnp_Locale'     => $vnp_Locale,
            'vnp_OrderInfo'  => $vnp_OrderInfo,
            'vnp_OrderType'  => $vnp_OrderType,
            'vnp_ReturnUrl'  => $vnp_Returnurl,
            'vnp_TxnRef'     => $vnp_TxnRef,
            'vnp_ExpireDate' => $expire,
        ];

        ksort($inputData);
        $query = '';
        $i = 0;
        $hashdata = '';
        foreach ($inputData as $key => $value) {
            if ($i === 1) {
                $hashdata .= '&' . urlencode($key) . '=' . urlencode((string) $value);
            } else {
                $hashdata .= urlencode($key) . '=' . urlencode((string) $value);
                $i = 1;
            }
            $query .= urlencode($key) . '=' . urlencode((string) $value) . '&';
        }

        $vnp_Url = $vnp_Url . '?' . $query;
        $vnpSecureHash = hash_hmac('sha512', $hashdata, $vnp_HashSecret);
        $vnp_Url .= 'vnp_SecureHash=' . $vnpSecureHash;

        return response()->json([
            'status' => 'success',
            'payUrl' => $vnp_Url,
        ], 200);
    }

    public function vnpayIpn(Request $request)
    {
        $verification = $this->processVnpayVerification($request->query());

        return response()->json([
            'RspCode' => $verification['rsp_code'],
            'Message' => $verification['message'],
        ], 200);
    }

    public function vnpayCallback(Request $request)
    {
        $verification = $this->processVnpayVerification($request->query());

        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/');
        $query = http_build_query(array_filter([
            'gateway'       => 'vnpay',
            'orderId'       => $verification['order_id'] ?? null,
            'paymentStatus' => $verification['redirect_status'],
            'code'          => $verification['rsp_code'],
        ], fn ($v) => $v !== null && $v !== ''));

        return redirect()->away("{$frontendUrl}/order?{$query}");
    }

    private function processVnpayVerification(array $params): array
    {
        $receivedHash = (string) ($params['vnp_SecureHash'] ?? '');
        if ($receivedHash === '') {
            return [
                'ok'              => false,
                'rsp_code'        => '97',
                'redirect_status' => 'invalid',
                'message'         => 'Invalid signature',
            ];
        }

        $vnp_TmnCode = env('VNPAY_TMN_CODE') ?: 'H0FXLGFO';
        $vnp_HashSecret = env('VNPAY_HASH_SECRET') ?: 'IJVDDNUKRJBYDUZUQPYVQCJEIBMTNRRU';

        $inputData = [];
        foreach ($params as $key => $value) {
            if (!is_string($key) || !str_starts_with($key, 'vnp_')) {
                continue;
            }
            if ($key === 'vnp_SecureHash' || $key === 'vnp_SecureHashType') {
                continue;
            }
            if ($value === null || $value === '') {
                continue;
            }
            $inputData[$key] = (string) $value;
        }

        ksort($inputData);
        $hashParts = [];
        foreach ($inputData as $key => $value) {
            $hashParts[] = urlencode($key) . '=' . urlencode($value);
        }
        $hashData = implode('&', $hashParts);
        $expectedHash = hash_hmac('sha512', $hashData, $vnp_HashSecret);

        if (!hash_equals(strtolower($expectedHash), strtolower($receivedHash))) {
            Log::warning('VNPay callback/IPN signature verification failed', [
                'vnp_TxnRef' => $params['vnp_TxnRef'] ?? null,
            ]);

            return [
                'ok'              => false,
                'rsp_code'        => '97',
                'redirect_status' => 'invalid',
                'message'         => 'Invalid signature',
            ];
        }

        if (($inputData['vnp_TmnCode'] ?? '') !== (string) $vnp_TmnCode) {
            return [
                'ok'              => false,
                'rsp_code'        => '97',
                'redirect_status' => 'invalid',
                'message'         => 'Invalid TmnCode',
            ];
        }

        $txnRef = (string) ($inputData['vnp_TxnRef'] ?? '');
        if (!preg_match('/^(\d+)(?:_\d+)?$/', $txnRef, $matches)) {
            return [
                'ok'              => false,
                'rsp_code'        => '01',
                'redirect_status' => 'invalid',
                'message'         => 'Order not found',
            ];
        }

        if (!isset($inputData['vnp_Amount']) || !is_numeric($inputData['vnp_Amount'])) {
            return [
                'ok'              => false,
                'rsp_code'        => '04',
                'redirect_status' => 'invalid',
                'message'         => 'Invalid amount',
            ];
        }

        $orderId = (int) $matches[1];
        $vnpAmount = (int) $inputData['vnp_Amount'];
        $responseCode = (string) ($inputData['vnp_ResponseCode'] ?? '');
        $transactionStatus = (string) ($inputData['vnp_TransactionStatus'] ?? $responseCode);
        $transactionNo = trim((string) ($inputData['vnp_TransactionNo'] ?? ''));

        return DB::transaction(function () use ($orderId, $vnpAmount, $responseCode, $transactionStatus, $transactionNo) {
            $order = Order::where('ma_don_hang', $orderId)->lockForUpdate()->first();
            if (!$order) {
                return [
                    'ok'              => false,
                    'rsp_code'        => '01',
                    'order_id'        => $orderId,
                    'redirect_status' => 'failed',
                    'message'         => 'Order not found',
                ];
            }

            $payment = Payment::where('ma_don_hang', $order->ma_don_hang)->lockForUpdate()->first();
            if (!$payment) {
                return [
                    'ok'              => false,
                    'rsp_code'        => '01',
                    'order_id'        => $orderId,
                    'redirect_status' => 'failed',
                    'message'         => 'Payment record not found',
                ];
            }

            $expectedVnpAmount = (int) round((float) $order->tong_thanh_toan) * 100;
            if ($vnpAmount !== $expectedVnpAmount) {
                Log::warning('VNPay amount mismatch', [
                    'order_id'        => $orderId,
                    'expected_amount' => $expectedVnpAmount,
                    'received_amount' => $vnpAmount,
                ]);

                return [
                    'ok'              => false,
                    'rsp_code'        => '04',
                    'order_id'        => $orderId,
                    'redirect_status' => 'invalid',
                    'message'         => 'Invalid amount',
                ];
            }

            if ($transactionNo !== '' && $transactionNo !== '0'
                && $this->isTransactionIdUsedByAnotherOrder($transactionNo, (int) $order->ma_don_hang)
            ) {
                return [
                    'ok'              => false,
                    'rsp_code'        => '02',
                    'order_id'        => $orderId,
                    'redirect_status' => 'invalid',
                    'message'         => 'Duplicate transaction',
                ];
            }

            // Chống xử lý lặp
            if ($payment->trang_thai_thanh_toan === 'SUCCESS') {
                return [
                    'ok'              => true,
                    'rsp_code'        => '02',
                    'order_id'        => $orderId,
                    'redirect_status' => 'success',
                    'message'         => 'Order already confirmed',
                ];
            }

            if ($order->trang_thai_don_hang === 'CANCELLED') {
                return [
                    'ok'              => false,
                    'rsp_code'        => '02',
                    'order_id'        => $orderId,
                    'redirect_status' => 'failed',
                    'message'         => 'Order already cancelled',
                ];
            }

            $isSuccess = ($responseCode === '00' && $transactionStatus === '00');
            if ($isSuccess) {
                if ($transactionNo === '' || $transactionNo === '0') {
                    return [
                        'ok'              => false,
                        'rsp_code'        => '97',
                        'order_id'        => $orderId,
                        'redirect_status' => 'invalid',
                        'message'         => 'Missing transaction number',
                    ];
                }

                $updateData = [
                    'trang_thai_thanh_toan' => 'SUCCESS',
                    'ngay_thanh_toan'       => now(),
                ];
                self::assignPaymentTransactionColumns($updateData, $transactionNo);
                $payment->update($updateData);

                return [
                    'ok'              => true,
                    'rsp_code'        => '00',
                    'order_id'        => $orderId,
                    'redirect_status' => 'success',
                    'message'         => 'Confirm Success',
                ];
            }

            $updateData = [
                'trang_thai_thanh_toan' => 'FAILED',
            ];
            if ($transactionNo !== '' && $transactionNo !== '0') {
                self::assignPaymentTransactionColumns($updateData, $transactionNo);
            }
            $payment->update($updateData);

            return [
                'ok'              => true,
                'rsp_code'        => '00',
                'order_id'        => $orderId,
                'redirect_status' => 'failed',
                'message'         => 'Confirm Success',
            ];
        });
    }

    public static function assignPaymentTransactionColumns(array &$payload, ?string $transactionId): void
    {
        if (Schema::hasColumn('thanhtoan', 'ma_giao_dich_cong')) {
            $payload['ma_giao_dich_cong'] = $transactionId;
        }
        if (Schema::hasColumn('thanhtoan', 'ma_giao_dich_thanh_cong')) {
            $payload['ma_giao_dich_thanh_cong'] = $transactionId;
        }
    }

    public static function readPaymentTransactionId(?Payment $payment): ?string
    {
        if (!$payment) {
            return null;
        }

        return $payment->ma_giao_dich_cong
            ?? $payment->ma_giao_dich_thanh_cong
            ?? null;
    }

    private function isTransactionIdUsedByAnotherOrder(string $transactionId, int $orderId): bool
    {
        $hasGatewayCol = Schema::hasColumn('thanhtoan', 'ma_giao_dich_cong');
        $hasLegacyCol = Schema::hasColumn('thanhtoan', 'ma_giao_dich_thanh_cong');

        if (!$hasGatewayCol && !$hasLegacyCol) {
            return false;
        }

        return DB::table('thanhtoan')
            ->where('ma_don_hang', '!=', $orderId)
            ->where(function ($query) use ($transactionId, $hasGatewayCol, $hasLegacyCol) {
                if ($hasGatewayCol) {
                    $query->orWhere('ma_giao_dich_cong', $transactionId);
                }
                if ($hasLegacyCol) {
                    $query->orWhere('ma_giao_dich_thanh_cong', $transactionId);
                }
            })
            ->exists();
    }
}
