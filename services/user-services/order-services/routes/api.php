<?php

use App\Http\Controllers\AdminOrderController;
use App\Http\Controllers\CartController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PaymentController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::prefix('cart')->group(function () {
    Route::get('/me', [CartController::class, 'getMyCart']);
    Route::post('/add', [CartController::class, 'addToCart']);
    Route::get('/{userID}', [CartController::class, 'getCart']);
    Route::put('/update', [CartController::class, 'updateQuantity']);
    Route::delete('/remove', [CartController::class, 'deleteItem']);
});

// Vòng đời đơn hàng khách hàng (OrderController)
Route::prefix('orders')->group(function () {
    Route::get('/me', [OrderController::class, 'getMyOrders']);
    Route::post('/checkout', [OrderController::class, 'checkout']);
    Route::get('/user/{userId}', [OrderController::class, 'getOrders']);
    Route::get('/{orderId}', [OrderController::class, 'getOrderDetail'])->whereNumber('orderId');
    Route::put('/{orderId}/cancel', [OrderController::class, 'cancelOrder'])->whereNumber('orderId');
    Route::put('/{orderId}/confirm-received', [OrderController::class, 'confirmReceived'])->whereNumber('orderId');
});

// Thanh toán MoMo / VNPay & Callback/IPN (PaymentController)
Route::prefix('payments')->group(function () {
    Route::post('/momo/ipn', [PaymentController::class, 'momoIpn']);
    Route::get('/momo/callback', [PaymentController::class, 'momoCallback']);
    Route::get('/vnpay/ipn', [PaymentController::class, 'vnpayIpn']);
    Route::get('/vnpay/callback', [PaymentController::class, 'vnpayCallback']);

    Route::get('/{orderId}/status', [PaymentController::class, 'getPaymentStatus'])->whereNumber('orderId');
    Route::post('/{orderId}/momo', [PaymentController::class, 'payment_momo'])->whereNumber('orderId');
    Route::post('/{orderId}/vnpay', [PaymentController::class, 'payment_vnpay'])->whereNumber('orderId');
});

// Quản lý đơn hàng dành cho Staff / Admin (AdminOrderController)
Route::prefix('admin/orders')->group(function () {
    Route::get('/', [AdminOrderController::class, 'getAllOrders']);
    Route::put('/{orderId}/status', [AdminOrderController::class, 'updateOrderStatus'])->whereNumber('orderId');
    Route::put('/{orderId}/payment', [AdminOrderController::class, 'updatePaymentStatus'])->whereNumber('orderId');
});

// Internal API contract for downstream services (e.g., after-sales-service)
Route::prefix('internal/orders')->group(function () {
    Route::get('/{orderId}/verify-purchase', [OrderController::class, 'verifyPurchase'])->whereNumber('orderId');
});
