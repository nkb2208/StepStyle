<?php

namespace App\OpenApi;

use OpenApi\Attributes as OA;

#[OA\Info(
    version: '1.0.0',
    title: 'StepStyle Order & Payment Service API',
    description: 'Tài liệu OpenAPI cho dịch vụ Giỏ hàng, Đặt hàng, Thanh toán (MoMo / VNPay) và Quản trị đơn hàng của StepStyle. Nhấn nút **Authorize** ở góc trên bên phải và dán JWT Access Token (lấy từ Auth Service `/api/auth/login`) để chạy thử trực tiếp các API cần đăng nhập.'
)]
#[OA\Server(url: 'http://localhost:8000', description: 'Docker / Localhost (8000)')]
#[OA\Server(url: 'http://127.0.0.1:8000', description: 'Local Artisan Serve (127.0.0.1:8000)')]
#[OA\SecurityScheme(
    securityScheme: 'bearerAuth',
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Nhập JWT Access Token từ Auth Service (chỉ cần dán token, Swagger tự thêm tiền tố Bearer).'
)]
#[OA\SecurityScheme(
    securityScheme: 'internalApiKey',
    type: 'apiKey',
    in: 'header',
    name: 'X-Internal-Api-Key',
    description: 'Khóa nội bộ (nếu cấu hình INTERNAL_API_KEY) dùng cho giao tiếp giữa các microservice.'
)]
#[OA\Tag(name: 'Cart', description: 'Quản lý giỏ hàng (CartController)')]
#[OA\Tag(name: 'Orders', description: 'Vòng đời đơn hàng khách hàng (OrderController)')]
#[OA\Tag(name: 'Payments', description: 'Thanh toán MoMo / VNPay & Callback/IPN (PaymentController)')]
#[OA\Tag(name: 'Admin Orders', description: 'Quản lý đơn hàng dành cho Staff / Admin (AdminOrderController)')]
#[OA\Tag(name: 'Internal', description: 'API nội bộ cho các microservice khác (after-sales-service...)')]
final class OrderServiceApiSpec
{
    // =========================================================================
    // CART (CartController)
    // =========================================================================

    #[OA\Get(
        path: '/api/cart/me',
        tags: ['Cart'],
        summary: 'Lấy giỏ hàng của người dùng đang đăng nhập',
        security: [['bearerAuth' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Thông tin giỏ hàng và danh sách sản phẩm'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập hoặc token không hợp lệ'),
        ]
    )]
    public function getMyCart(): void {}

    #[OA\Get(
        path: '/api/cart/{userID}',
        tags: ['Cart'],
        summary: 'Lấy giỏ hàng theo mã người dùng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'userID', in: 'path', required: true, description: 'Mã người dùng trong MySQL', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Thông tin giỏ hàng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền truy cập giỏ hàng người khác'),
            new OA\Response(response: 422, description: 'Mã người dùng không hợp lệ'),
        ]
    )]
    public function getCart(): void {}

    #[OA\Post(
        path: '/api/cart/add',
        tags: ['Cart'],
        summary: 'Thêm sản phẩm vào giỏ hàng',
        security: [['bearerAuth' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['ma_bien_the', 'so_luong'],
                properties: [
                    new OA\Property(property: 'ma_nguoi_dung', type: 'integer', nullable: true, example: 1, description: 'Tùy chọn; nếu bỏ trống backend tự lấy theo token'),
                    new OA\Property(property: 'ma_bien_the', type: 'integer', example: 1),
                    new OA\Property(property: 'so_luong', type: 'integer', minimum: 1, example: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Thêm vào giỏ hàng thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền sở hữu'),
            new OA\Response(response: 404, description: 'Biến thể sản phẩm không tồn tại'),
            new OA\Response(response: 409, description: 'Số lượng vượt quá tồn kho hiện có'),
        ]
    )]
    public function addToCart(): void {}

    #[OA\Put(
        path: '/api/cart/update',
        tags: ['Cart'],
        summary: 'Cập nhật số lượng / phân loại sản phẩm trong giỏ hàng',
        security: [['bearerAuth' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['ma_bien_the', 'so_luong'],
                properties: [
                    new OA\Property(property: 'ma_nguoi_dung', type: 'integer', nullable: true, example: 1),
                    new OA\Property(property: 'ma_bien_the', type: 'integer', example: 1),
                    new OA\Property(property: 'so_luong', type: 'integer', minimum: 1, example: 2),
                    new OA\Property(property: 'kich_co', type: 'string', nullable: true, example: '41'),
                    new OA\Property(property: 'mau_sac', type: 'string', nullable: true, example: 'Trắng'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Cập nhật thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền sở hữu'),
            new OA\Response(response: 404, description: 'Không tìm thấy giỏ hàng hoặc sản phẩm'),
            new OA\Response(response: 409, description: 'Số lượng vượt quá tồn kho'),
        ]
    )]
    public function updateQuantity(): void {}

    #[OA\Delete(
        path: '/api/cart/remove',
        tags: ['Cart'],
        summary: 'Xóa sản phẩm khỏi giỏ hàng',
        security: [['bearerAuth' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['ma_bien_the'],
                properties: [
                    new OA\Property(property: 'ma_nguoi_dung', type: 'integer', nullable: true, example: 1),
                    new OA\Property(property: 'ma_bien_the', type: 'integer', example: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Xóa sản phẩm thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền sở hữu'),
            new OA\Response(response: 404, description: 'Không tìm thấy giỏ hàng hoặc sản phẩm'),
        ]
    )]
    public function deleteCartItem(): void {}

    // =========================================================================
    // ORDERS (OrderController)
    // =========================================================================

    #[OA\Post(
        path: '/api/orders/checkout',
        tags: ['Orders'],
        summary: 'Đặt hàng (Backend tự tính giá, phí vận chuyển, ưu đãi VIP, voucher & chống tạo đơn trùng bằng Idempotency-Key)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Idempotency-Key',
                in: 'header',
                required: false,
                description: 'UUID chống tạo đơn trùng khi nhấn đặt hàng nhiều lần (8-100 ký tự).',
                schema: new OA\Schema(type: 'string', example: '550e8400-e29b-41d4-a716-446655440000')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['ten_nguoi_nhan', 'so_dien_thoai_nhan', 'dia_chi_giao_hang', 'ma_phuong_thuc', 'items'],
                properties: [
                    new OA\Property(property: 'ma_nguoi_dung', type: 'integer', nullable: true, example: 1, description: 'Tùy chọn; nếu bỏ trống backend lấy theo token'),
                    new OA\Property(property: 'ten_nguoi_nhan', type: 'string', example: 'Nguyễn Văn A'),
                    new OA\Property(property: 'so_dien_thoai_nhan', type: 'string', example: '0901234567'),
                    new OA\Property(property: 'dia_chi_giao_hang', type: 'string', example: '123 Nguyễn Huệ, Q.1, TP.HCM'),
                    new OA\Property(property: 'ma_phuong_thuc', type: 'integer', example: 1, description: '1=COD, 2=VietQR, 3=MoMo, 4=VNPay'),
                    new OA\Property(property: 'code_giam_gia', type: 'string', nullable: true, example: null),
                    new OA\Property(property: 'ghi_chu', type: 'string', nullable: true, example: 'Giao giờ hành chính'),
                    new OA\Property(
                        property: 'items',
                        type: 'array',
                        items: new OA\Items(
                            required: ['ma_bien_the', 'so_luong'],
                            properties: [
                                new OA\Property(property: 'ma_bien_the', type: 'integer', example: 1),
                                new OA\Property(property: 'so_luong', type: 'integer', minimum: 1, example: 1),
                            ]
                        )
                    ),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Đặt hàng thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền đặt hàng thay người khác'),
            new OA\Response(response: 409, description: 'Không đủ tồn kho hoặc voucher hết lượt'),
            new OA\Response(response: 422, description: 'Dữ liệu đầu vào hoặc voucher không hợp lệ'),
        ]
    )]
    public function checkout(): void {}

    #[OA\Get(
        path: '/api/orders/me',
        tags: ['Orders'],
        summary: 'Lấy danh sách đơn hàng của người dùng đang đăng nhập',
        security: [['bearerAuth' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Danh sách đơn hàng kèm items (có ma_san_pham, hinh_anh) và payment'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
        ]
    )]
    public function getMyOrders(): void {}

    #[OA\Get(
        path: '/api/orders/user/{userId}',
        tags: ['Orders'],
        summary: 'Lấy danh sách đơn hàng theo mã người dùng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'userId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Danh sách đơn hàng của người dùng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền xem đơn của người khác'),
        ]
    )]
    public function getOrders(): void {}

    #[OA\Get(
        path: '/api/orders/{orderId}',
        tags: ['Orders'],
        summary: 'Lấy chi tiết một đơn hàng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2001)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Chi tiết đơn hàng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền xem đơn này'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
        ]
    )]
    public function getOrderDetail(): void {}

    #[OA\Put(
        path: '/api/orders/{orderId}/cancel',
        tags: ['Orders'],
        summary: 'Hủy đơn hàng (chỉ đơn PENDING, hoàn tồn kho & voucher nguyên tử)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1001)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Hủy đơn hàng thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 409, description: 'Đơn hàng đã hủy trước đó hoặc không ở trạng thái PENDING'),
        ]
    )]
    public function cancelOrder(): void {}

    #[OA\Put(
        path: '/api/orders/{orderId}/confirm-received',
        tags: ['Orders'],
        summary: 'Khách hàng xác nhận đã nhận hàng (SHIPPED -> DELIVERED)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2003)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Chuyển đơn sang DELIVERED và cập nhật thanh toán SUCCESS'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 409, description: 'Đơn không ở trạng thái SHIPPED hoặc đã DELIVERED trước đó'),
        ]
    )]
    public function confirmReceived(): void {}

    // =========================================================================
    // PAYMENTS (PaymentController)
    // =========================================================================

    #[OA\Get(
        path: '/api/payments/{orderId}/status',
        tags: ['Payments'],
        summary: 'Truy vấn trạng thái thanh toán thực tế từ backend cho đơn hàng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2001)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Trạng thái thanh toán và mã giao dịch cổng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
        ]
    )]
    public function getPaymentStatus(): void {}

    #[OA\Post(
        path: '/api/payments/{orderId}/momo',
        tags: ['Payments'],
        summary: 'Khởi tạo đường dẫn thanh toán MoMo cho đơn hàng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2003)),
        ],
        requestBody: new OA\RequestBody(
            required: false,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'requestType', type: 'string', example: 'captureWallet'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Trả về payUrl chuyển hướng sang cổng MoMo'),
            new OA\Response(response: 400, description: 'Cổng MoMo từ chối kết nối'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 409, description: 'Đơn đã hủy hoặc đã thanh toán thành công'),
        ]
    )]
    public function paymentMomo(): void {}

    #[OA\Post(
        path: '/api/payments/momo/ipn',
        tags: ['Payments'],
        summary: 'MoMo IPN webhook (Backend xác minh chữ ký HMAC-SHA256, số tiền & chống lặp)',
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['partnerCode', 'orderId', 'requestId', 'amount', 'orderInfo', 'orderType', 'transId', 'resultCode', 'message', 'payType', 'responseTime', 'signature'],
                properties: [
                    new OA\Property(property: 'partnerCode', type: 'string', example: 'MOMOBKUN20180529'),
                    new OA\Property(property: 'orderId', type: 'string', example: '2003_1700000000'),
                    new OA\Property(property: 'requestId', type: 'string', example: '2003_1700000000'),
                    new OA\Property(property: 'amount', type: 'integer', example: 3890000),
                    new OA\Property(property: 'orderInfo', type: 'string', example: 'Thanh toan don hang #2003'),
                    new OA\Property(property: 'orderType', type: 'string', example: 'momo_wallet'),
                    new OA\Property(property: 'transId', type: 'string', example: 'MOMO_TX_001'),
                    new OA\Property(property: 'resultCode', type: 'integer', example: 0),
                    new OA\Property(property: 'message', type: 'string', example: 'Successful.'),
                    new OA\Property(property: 'payType', type: 'string', example: 'qr'),
                    new OA\Property(property: 'responseTime', type: 'integer', example: 1700000100),
                    new OA\Property(property: 'extraData', type: 'string', example: ''),
                    new OA\Property(property: 'signature', type: 'string', example: 'hmac_sha256_signature'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Xác minh & xử lý IPN thành công (hoặc ALREADY_CONFIRMED)'),
            new OA\Response(response: 400, description: 'Thiếu tham số, sai chữ ký hoặc lệch số tiền'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng / thanh toán'),
            new OA\Response(response: 409, description: 'Trùng mã giao dịch hoặc đơn đã hủy'),
        ]
    )]
    public function momoIpn(): void {}

    #[OA\Get(
        path: '/api/payments/momo/callback',
        tags: ['Payments'],
        summary: 'MoMo Return Callback (xác minh giao dịch và chuyển hướng về trang /order)',
        parameters: [
            new OA\Parameter(name: 'partnerCode', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'orderId', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'requestId', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'amount', in: 'query', required: true, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'orderInfo', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'orderType', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'transId', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'resultCode', in: 'query', required: true, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'message', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'payType', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'responseTime', in: 'query', required: true, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'signature', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
        ],
        responses: [
            new OA\Response(response: 302, description: 'Chuyển hướng về Frontend /order kèm trạng thái thanh toán'),
        ]
    )]
    public function momoCallback(): void {}

    #[OA\Post(
        path: '/api/payments/{orderId}/vnpay',
        tags: ['Payments'],
        summary: 'Khởi tạo đường dẫn thanh toán VNPay cho đơn hàng',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2003)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Trả về payUrl chuyển hướng sang cổng VNPay'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 409, description: 'Đơn đã hủy hoặc đã thanh toán thành công'),
        ]
    )]
    public function paymentVnpay(): void {}

    #[OA\Get(
        path: '/api/payments/vnpay/ipn',
        tags: ['Payments'],
        summary: 'VNPay IPN webhook (xác minh HMAC-SHA512, số tiền & chống xử lý lặp)',
        parameters: [
            new OA\Parameter(name: 'vnp_TmnCode', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_Amount', in: 'query', required: true, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'vnp_TxnRef', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_ResponseCode', in: 'query', required: true, schema: new OA\Schema(type: 'string', example: '00')),
            new OA\Parameter(name: 'vnp_TransactionStatus', in: 'query', required: false, schema: new OA\Schema(type: 'string', example: '00')),
            new OA\Parameter(name: 'vnp_TransactionNo', in: 'query', required: false, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_SecureHash', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Trả về mã RspCode chuẩn VNPay (00, 01, 02, 04, 97)'),
        ]
    )]
    public function vnpayIpn(): void {}

    #[OA\Get(
        path: '/api/payments/vnpay/callback',
        tags: ['Payments'],
        summary: 'VNPay Return Callback (xác minh giao dịch và chuyển hướng về trang /order)',
        parameters: [
            new OA\Parameter(name: 'vnp_TmnCode', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_Amount', in: 'query', required: true, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'vnp_TxnRef', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_ResponseCode', in: 'query', required: true, schema: new OA\Schema(type: 'string', example: '00')),
            new OA\Parameter(name: 'vnp_TransactionNo', in: 'query', required: false, schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'vnp_SecureHash', in: 'query', required: true, schema: new OA\Schema(type: 'string')),
        ],
        responses: [
            new OA\Response(response: 302, description: 'Chuyển hướng về Frontend /order kèm trạng thái thanh toán'),
        ]
    )]
    public function vnpayCallback(): void {}

    // =========================================================================
    // ADMIN ORDERS (AdminOrderController)
    // =========================================================================

    #[OA\Get(
        path: '/api/admin/orders',
        tags: ['Admin Orders'],
        summary: 'Lấy toàn bộ danh sách đơn hàng (chỉ ADMIN / STAFF)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(
                name: 'status',
                in: 'query',
                required: false,
                description: 'Lọc theo trạng thái đơn hàng',
                schema: new OA\Schema(type: 'string', enum: ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'])
            ),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Danh sách toàn bộ đơn hàng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Yêu cầu quyền ADMIN hoặc STAFF'),
        ]
    )]
    public function getAllOrders(): void {}

    #[OA\Put(
        path: '/api/admin/orders/{orderId}/status',
        tags: ['Admin Orders'],
        summary: 'Cập nhật trạng thái đơn hàng (chỉ ADMIN / STAFF)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2003)),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['trang_thai_don_hang'],
                properties: [
                    new OA\Property(
                        property: 'trang_thai_don_hang',
                        type: 'string',
                        enum: ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
                        example: 'SHIPPED'
                    ),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Cập nhật trạng thái đơn hàng thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Yêu cầu quyền ADMIN hoặc STAFF'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 409, description: 'Không thể thay đổi trạng thái đơn đã hủy'),
        ]
    )]
    public function updateOrderStatus(): void {}

    #[OA\Put(
        path: '/api/admin/orders/{orderId}/payment',
        tags: ['Admin Orders'],
        summary: 'Cập nhật trạng thái thanh toán của đơn hàng (chỉ ADMIN / STAFF)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2003)),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['trang_thai_thanh_toan'],
                properties: [
                    new OA\Property(
                        property: 'trang_thai_thanh_toan',
                        type: 'string',
                        enum: ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'],
                        example: 'SUCCESS'
                    ),
                    new OA\Property(property: 'ma_giao_dich_cong', type: 'string', nullable: true, example: 'ADMIN_CONFIRM_001'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Cập nhật thanh toán thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Yêu cầu quyền ADMIN hoặc STAFF'),
            new OA\Response(response: 404, description: 'Không tìm thấy bản ghi thanh toán'),
        ]
    )]
    public function updatePaymentStatus(): void {}

    // =========================================================================
    // INTERNAL (OrderController)
    // =========================================================================

    #[OA\Get(
        path: '/api/internal/orders/{orderId}/verify-purchase',
        tags: ['Internal'],
        summary: 'Xác minh khách đã mua và nhận hàng (dùng cho after-sales-service)',
        security: [['internalApiKey' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2001)),
            new OA\Parameter(name: 'ma_nguoi_dung', in: 'query', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'ma_san_pham', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 6)),
            new OA\Parameter(name: 'ma_bien_the', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'require_delivered', in: 'query', required: false, schema: new OA\Schema(type: 'boolean', default: true)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Kết quả xác minh (eligible, reason_code, checks, order)'),
            new OA\Response(response: 401, description: 'Internal API key không hợp lệ'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
        ]
    )]
    public function verifyPurchase(): void {}
}
