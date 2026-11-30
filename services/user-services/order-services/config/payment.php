<?php

return [
    // Mã phương thức thanh toán thống nhất theo bảng phuongthucthanhtoan (StepStyle-v2.sql)
    'methods' => [
        'cod'           => (int) env('PAYMENT_METHOD_COD', 1),
        'bank_transfer' => (int) env('PAYMENT_METHOD_BANK_TRANSFER', 2),
        'momo'          => (int) env('PAYMENT_METHOD_MOMO', 3),
        'vnpay'         => (int) env('PAYMENT_METHOD_VNPAY', 4),
    ],

    // Khóa xác thực nội bộ bắt buộc cho API /api/internal/orders/{orderId}/verify-purchase
    'internal_api_key' => (string) env('INTERNAL_API_KEY', ''),

    'order_service_url' => rtrim((string) env('ORDER_SERVICE_URL', 'http://127.0.0.1:8000'), '/'),
    'frontend_url'      => rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/'),

    'momo' => [
        'endpoint'     => (string) env('MOMO_ENDPOINT', 'https://test-payment.momo.vn/v2/gateway/api/create'),
        'partner_code' => (string) env('MOMO_PARTNER_CODE', ''),
        'access_key'   => (string) env('MOMO_ACCESS_KEY', ''),
        'secret_key'   => (string) env('MOMO_SECRET_KEY', ''),
        'verify_ssl'   => filter_var(env('MOMO_VERIFY_SSL', true), FILTER_VALIDATE_BOOL),
    ],

    'vnpay' => [
        'url'         => (string) env('VNPAY_URL', 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html'),
        'tmn_code'    => (string) env('VNPAY_TMN_CODE', ''),
        'hash_secret' => (string) env('VNPAY_HASH_SECRET', ''),
    ],
];
