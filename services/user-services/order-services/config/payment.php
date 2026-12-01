<?php

return [
    // Hệ thống chỉ hỗ trợ thanh toán khi nhận hàng (COD)
    'methods' => [
        'cod' => (int) env('PAYMENT_METHOD_COD', 1),
    ],

    // Khóa xác thực nội bộ bắt buộc cho API /api/internal/orders/{orderId}/verify-purchase
    'internal_api_key' => (string) env('INTERNAL_API_KEY', ''),

    'order_service_url' => rtrim((string) env('ORDER_SERVICE_URL', 'http://127.0.0.1:8000'), '/'),
    'frontend_url'      => rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/'),
];
