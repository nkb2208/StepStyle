<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Services\IamAuthService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class PaymentController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    /**
     * Truy vấn trạng thái thanh toán chính thức của đơn hàng từ backend.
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

    /**
     * Khởi tạo phiên thanh toán MoMo (kiểm tra đúng phương thức MoMo, đọc khóa từ config/env, bật TLS mặc định).
     */
    public function payment_momo(Request $request, $orderID)
    {
        [$order, $error] = $this->loadPayableOrder($request, $orderID, (int) config('payment.methods.momo', 3), 'MoMo');
        if ($error) {
            return $error;
        }

        $partnerCode = (string) config('payment.momo.partner_code', '');
        $accessKey = (string) config('payment.momo.access_key', '');
        $secretKey = (string) config('payment.momo.secret_key', '');
        $endpoint = (string) config('payment.momo.endpoint', '');

        if ($partnerCode === '' || $accessKey === '' || $secretKey === '' || $endpoint === '') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Cổng thanh toán MoMo chưa được cấu hình đầy đủ trên máy chủ.',
            ], 500);
        }

        $amountInt = (int) round((float) $order->tong_thanh_toan);

        // Chống tạo phiên thanh toán trùng khi người dùng nhấn lặp trong thời gian phiên cũ còn hiệu lực
        $sessionKey = self::sessionCacheKey('momo', (int) $order->ma_don_hang);
        $cached = self::getCachedSession($sessionKey);
        if ($cached && (int) ($cached['amount'] ?? 0) === $amountInt && !empty($cached['payUrl'])) {
            return response()->json([
                'status'         => 'success',
                'reused_session' => true,
                'payUrl'         => $cached['payUrl'],
            ], 200);
        }

        $orderServiceUrl = (string) config('payment.order_service_url');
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

            // Bật xác minh chứng chỉ TLS mặc định; chỉ tắt nếu env MOMO_VERIFY_SSL=false
            $httpClient = Http::timeout(10);
            if (!(bool) config('payment.momo.verify_ssl', true)) {
                $httpClient = $httpClient->withoutVerifying();
            }

            $response = $httpClient->post($endpoint, [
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
                self::storeCachedSession($sessionKey, $result['payUrl'], $amountInt);

                return response()->json([
                    'status' => 'success',
                    'payUrl' => $result['payUrl'],
                ], 200);
            }

            return response()->json([
                'status'  => 'error',
                'message' => $result['message'] ?? 'Cổng MoMo từ chối kết nối (HTTP ' . $response->status() . ').',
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
            'status'     => $verification['ok'] ? 'success' : 'error',
            'code'       => $verification['code'],
            'resultCode' => $verification['ok'] ? 0 : 1,
            'message'    => $verification['message'],
            'order_id'   => $verification['order_id'] ?? null,
            'payment'    => $verification['payment_status'] ?? null,
        ], $verification['http']);
    }

    public function momoCallback(Request $request)
    {
        $verification = $this->processMomoVerification($request->query());
        $frontendUrl = (string) config('payment.frontend_url');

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

        $configuredPartnerCode = (string) config('payment.momo.partner_code', '');
        $accessKey = (string) config('payment.momo.access_key', '');
        $secretKey = (string) config('payment.momo.secret_key', '');

        if ($configuredPartnerCode === '' || $accessKey === '' || $secretKey === '') {
            return [
                'ok'              => false,
                'http'            => 500,
                'code'            => 'GATEWAY_NOT_CONFIGURED',
                'redirect_status' => 'invalid',
                'message'         => 'Cấu hình MoMo trên máy chủ chưa đầy đủ.',
            ];
        }

        if ((string) $data['partnerCode'] !== $configuredPartnerCode) {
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
            Log::warning('MoMo signature verification failed', ['orderId' => $data['orderId']]);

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
                $payment->update([
                    'trang_thai_thanh_toan' => 'SUCCESS',
                    'ma_giao_dich_cong'     => $transId,
                    'ngay_thanh_toan'       => now(),
                ]);
                self::clearCachedPaymentSessions($orderId);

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

            $payment->update([
                'trang_thai_thanh_toan' => 'FAILED',
                'ma_giao_dich_cong'     => $transId,
            ]);
            self::clearCachedPaymentSessions($orderId);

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

    /**
     * Khởi tạo phiên thanh toán VNPay (kiểm tra đúng phương thức VNPay, đọc khóa từ config/env).
     */
    public function payment_vnpay(Request $request, $orderID)
    {
        [$order, $error] = $this->loadPayableOrder($request, $orderID, (int) config('payment.methods.vnpay', 4), 'VNPay');
        if ($error) {
            return $error;
        }

        $vnpTmnCode = (string) config('payment.vnpay.tmn_code', '');
        $vnpHashSecret = (string) config('payment.vnpay.hash_secret', '');
        $vnpUrl = (string) config('payment.vnpay.url', '');

        if ($vnpTmnCode === '' || $vnpHashSecret === '' || $vnpUrl === '') {
            return response()->json([
                'status'  => 'error',
                'message' => 'Cổng thanh toán VNPay chưa được cấu hình đầy đủ trên máy chủ.',
            ], 500);
        }

        $amount = (int) round((float) $order->tong_thanh_toan);

        $sessionKey = self::sessionCacheKey('vnpay', (int) $order->ma_don_hang);
        $cached = self::getCachedSession($sessionKey);
        if ($cached && (int) ($cached['amount'] ?? 0) === $amount && !empty($cached['payUrl'])) {
            return response()->json([
                'status'         => 'success',
                'reused_session' => true,
                'payUrl'         => $cached['payUrl'],
            ], 200);
        }

        date_default_timezone_set('Asia/Ho_Chi_Minh');

        $orderServiceUrl = (string) config('payment.order_service_url');
        $vnpReturnUrl = "{$orderServiceUrl}/api/payments/vnpay/callback";
        $vnpTxnRef = $order->ma_don_hang . '_' . time();
        $startTime = date('YmdHis');
        $expire = date('YmdHis', strtotime('+15 minutes', strtotime($startTime)));

        $inputData = [
            'vnp_Version'    => '2.1.0',
            'vnp_TmnCode'    => $vnpTmnCode,
            'vnp_Amount'     => $amount * 100,
            'vnp_Command'    => 'pay',
            'vnp_CreateDate' => $startTime,
            'vnp_CurrCode'   => 'VND',
            'vnp_IpAddr'     => $request->ip() ?? '127.0.0.1',
            'vnp_Locale'     => 'vn',
            'vnp_OrderInfo'  => 'Thanh toan don hang StepStyle ' . $order->ma_don_hang,
            'vnp_OrderType'  => 'billpayment',
            'vnp_ReturnUrl'  => $vnpReturnUrl,
            'vnp_TxnRef'     => $vnpTxnRef,
            'vnp_ExpireDate' => $expire,
        ];

        ksort($inputData);
        $query = '';
        $hashdata = '';
        $i = 0;
        foreach ($inputData as $key => $value) {
            if ($i === 1) {
                $hashdata .= '&' . urlencode($key) . '=' . urlencode((string) $value);
            } else {
                $hashdata .= urlencode($key) . '=' . urlencode((string) $value);
                $i = 1;
            }
            $query .= urlencode($key) . '=' . urlencode((string) $value) . '&';
        }

        $vnpSecureHash = hash_hmac('sha512', $hashdata, $vnpHashSecret);
        $payUrl = $vnpUrl . '?' . $query . 'vnp_SecureHash=' . $vnpSecureHash;

        self::storeCachedSession($sessionKey, $payUrl, $amount);

        return response()->json([
            'status' => 'success',
            'payUrl' => $payUrl,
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
        $frontendUrl = (string) config('payment.frontend_url');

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

        $vnpTmnCode = (string) config('payment.vnpay.tmn_code', '');
        $vnpHashSecret = (string) config('payment.vnpay.hash_secret', '');

        if ($vnpTmnCode === '' || $vnpHashSecret === '') {
            return [
                'ok'              => false,
                'rsp_code'        => '99',
                'redirect_status' => 'invalid',
                'message'         => 'Gateway not configured',
            ];
        }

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
        $expectedHash = hash_hmac('sha512', implode('&', $hashParts), $vnpHashSecret);

        if (!hash_equals(strtolower($expectedHash), strtolower($receivedHash))) {
            Log::warning('VNPay signature verification failed', ['vnp_TxnRef' => $params['vnp_TxnRef'] ?? null]);

            return [
                'ok'              => false,
                'rsp_code'        => '97',
                'redirect_status' => 'invalid',
                'message'         => 'Invalid signature',
            ];
        }

        if (($inputData['vnp_TmnCode'] ?? '') !== $vnpTmnCode) {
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

                $payment->update([
                    'trang_thai_thanh_toan' => 'SUCCESS',
                    'ma_giao_dich_cong'     => $transactionNo,
                    'ngay_thanh_toan'       => now(),
                ]);
                self::clearCachedPaymentSessions($orderId);

                return [
                    'ok'              => true,
                    'rsp_code'        => '00',
                    'order_id'        => $orderId,
                    'redirect_status' => 'success',
                    'message'         => 'Confirm Success',
                ];
            }

            $updateData = ['trang_thai_thanh_toan' => 'FAILED'];
            if ($transactionNo !== '' && $transactionNo !== '0') {
                $updateData['ma_giao_dich_cong'] = $transactionNo;
            }
            $payment->update($updateData);
            self::clearCachedPaymentSessions($orderId);

            return [
                'ok'              => true,
                'rsp_code'        => '00',
                'order_id'        => $orderId,
                'redirect_status' => 'failed',
                'message'         => 'Confirm Success',
            ];
        });
    }

    /**
     * Xác thực chủ đơn, kiểm tra trạng thái đơn và đúng phương thức thanh toán trước khi mở cổng MoMo/VNPay.
     */
    private function loadPayableOrder(Request $request, $orderID, int $expectedMethodId, string $gatewayName): array
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return [null, $authError];
        }

        $order = Order::with('payment')->find($orderID);
        if (!$order) {
            return [null, response()->json(['message' => 'Khong tim thay don hang'], 404)];
        }

        if ($denied = $this->iamAuth->authorizeOwner($authUser, (int) $order->ma_nguoi_dung)) {
            return [null, $denied];
        }

        if ($order->trang_thai_don_hang === 'CANCELLED') {
            return [null, response()->json([
                'status'  => 'error',
                'message' => 'Không thể thanh toán cho đơn hàng đã bị hủy.',
            ], 409)];
        }

        if (!$order->payment || (int) $order->payment->ma_phuong_thuc !== $expectedMethodId) {
            return [null, response()->json([
                'status'  => 'error',
                'message' => "Đơn hàng này không sử dụng phương thức thanh toán {$gatewayName}.",
            ], 422)];
        }

        if ($order->payment->trang_thai_thanh_toan === 'SUCCESS') {
            return [null, response()->json([
                'status'  => 'error',
                'message' => 'Đơn hàng này đã được thanh toán thành công trước đó.',
            ], 409)];
        }

        if ((int) round((float) $order->tong_thanh_toan) <= 0) {
            return [null, response()->json([
                'status'  => 'error',
                'message' => 'Số tiền thanh toán của đơn hàng không hợp lệ.',
            ], 422)];
        }

        return [$order, null];
    }

    private function isTransactionIdUsedByAnotherOrder(string $transactionId, int $orderId): bool
    {
        return DB::table('thanhtoan')
            ->where('ma_don_hang', '!=', $orderId)
            ->where('ma_giao_dich_cong', $transactionId)
            ->exists();
    }

    private static function sessionCacheKey(string $gateway, int $orderId): string
    {
        return "payment_session:{$gateway}:{$orderId}";
    }

    private static function getCachedSession(string $key): ?array
    {
        try {
            $value = Cache::get($key);
            return is_array($value) ? $value : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    private static function storeCachedSession(string $key, string $payUrl, int $amount): void
    {
        try {
            Cache::put($key, ['payUrl' => $payUrl, 'amount' => $amount], now()->addMinutes(10));
        } catch (\Throwable $e) {
            // Không chặn tạo phiên thanh toán nếu cache tạm lỗi
        }
    }

    public static function clearCachedPaymentSessions(int $orderId): void
    {
        try {
            Cache::forget(self::sessionCacheKey('momo', $orderId));
            Cache::forget(self::sessionCacheKey('vnpay', $orderId));
        } catch (\Throwable $e) {
        }
    }
}
