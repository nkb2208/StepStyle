<?php

namespace App\OpenApi;

use OpenApi\Attributes as OA;

#[OA\Info(
    version: '1.2.0',
    title: 'StepStyle Order & Payment Service API',
)]
#[OA\Server(url: 'http://localhost:8000', description: 'Docker / Localhost (8000)')]
#[OA\Server(url: 'http://127.0.0.1:8000', description: 'Local Artisan Serve (127.0.0.1:8000)')]
#[OA\SecurityScheme(
    securityScheme: 'bearerAuth',
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
)]
#[OA\SecurityScheme(
    securityScheme: 'internalApiKey',
    type: 'apiKey',
    in: 'header',
    name: 'X-Internal-Api-Key',
)]
#[OA\Tag(name: 'Cart', description: 'Quản lý giỏ hàng (CartController)')]
#[OA\Tag(name: 'Orders', description: 'Vòng đời đơn hàng khách hàng (OrderController)')]
#[OA\Tag(name: 'Payments', description: 'Trạng thái thanh toán COD (PaymentController)')]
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
        summary: 'Cập nhật số lượng, kích cỡ hoặc màu sắc sản phẩm trong giỏ hàng (updateCartItem)',
        security: [['bearerAuth' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['ma_bien_the', 'so_luong'],
                properties: [
                    new OA\Property(property: 'ma_nguoi_dung', type: 'integer', nullable: true, example: 1),
                    new OA\Property(property: 'ma_bien_the', type: 'integer', example: 1, description: 'Mã biến thể hiện tại trong giỏ'),
                    new OA\Property(property: 'ma_bien_the_moi', type: 'integer', nullable: true, example: 2, description: 'Mã biến thể mới muốn chuyển sang (cùng sản phẩm)'),
                    new OA\Property(property: 'so_luong', type: 'integer', minimum: 1, example: 2),
                    new OA\Property(property: 'kich_co', type: 'string', nullable: true, example: '41', description: 'Kích cỡ mới muốn chuyển sang (cùng sản phẩm)'),
                    new OA\Property(property: 'mau_sac', type: 'string', nullable: true, example: 'Trắng', description: 'Màu sắc mới muốn chuyển sang (cùng sản phẩm)'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Cập nhật số lượng / phân loại thành công'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền sở hữu'),
            new OA\Response(response: 404, description: 'Không tìm thấy giỏ hàng, sản phẩm hoặc biến thể đích'),
            new OA\Response(response: 409, description: 'Số lượng vượt quá tồn kho'),
            new OA\Response(response: 422, description: 'Biến thể mới không thuộc cùng sản phẩm hoặc dữ liệu không hợp lệ'),
        ]
    )]
    public function updateCartItem(): void {}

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
                required: true,
                description: 'UUID BẮT BUỘC chống tạo đơn trùng khi nhấn đặt hàng nhiều lần (8-100 ký tự, chỉ gồm chữ, số, -, _, .).',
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
                    new OA\Property(property: 'ma_phuong_thuc', type: 'integer', example: 1, description: 'Chỉ hỗ trợ 1 = Thanh toán khi nhận hàng (COD)'),
                    new OA\Property(property: 'ma_doi_tac_van_chuyen', type: 'string', nullable: true, example: 'ghtk', description: 'Mã đối tác vận chuyển đang bật do Admin cấu hình (ghtk, ghn, jnt, viettelpost)'),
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
            new OA\Response(response: 200, description: 'Đặt hàng thành công (hoặc trả lại đơn đã tạo nếu trùng Idempotency-Key & cùng nội dung)'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không có quyền đặt hàng thay người khác'),
            new OA\Response(response: 409, description: 'Idempotency-Key trùng nhưng khác nội dung đặt hàng, không đủ tồn kho hoặc voucher hết lượt'),
            new OA\Response(response: 422, description: 'Thiếu/sai định dạng Idempotency-Key, dữ liệu đầu vào hoặc voucher không hợp lệ'),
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
            new OA\Response(response: 200, description: 'Chuyển đơn sang DELIVERED (chỉ tự động cập nhật thanh toán SUCCESS đối với đơn COD)'),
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
        summary: 'Truy vấn trạng thái thanh toán của đơn hàng (COD)',
        security: [['bearerAuth' => []]],
        parameters: [
            new OA\Parameter(name: 'orderId', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 2001)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Trạng thái thanh toán của đơn hàng'),
            new OA\Response(response: 401, description: 'Chưa đăng nhập'),
            new OA\Response(response: 403, description: 'Không phải chủ đơn'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
        ]
    )]
    public function getPaymentStatus(): void {}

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
            new OA\Response(response: 401, description: 'Thiếu hoặc sai Header X-Internal-Api-Key'),
            new OA\Response(response: 404, description: 'Không tìm thấy đơn hàng'),
            new OA\Response(response: 503, description: 'INTERNAL_API_KEY chưa được cấu hình trên máy chủ'),
        ]
    )]
    public function verifyPurchase(): void {}
}
