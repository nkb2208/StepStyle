<?php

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

Route::prefix('orders')->group(function () {
    Route::get('/me', [OrderController::class, 'getMyOrders']);
    Route::post('/checkout', [OrderController::class, 'checkout']);
    Route::get('/user/{userId}', [OrderController::class, 'getOrders']);
    Route::get('/{orderId}', [OrderController::class, 'getOrderDetail'])->whereNumber('orderId');
    Route::put('/{orderId}/cancel', [OrderController::class, 'cancelOrder'])->whereNumber('orderId');
    Route::put('/{orderId}/confirm-received', [OrderController::class, 'confirmReceived'])->whereNumber('orderId');
});

Route::prefix('payments')->group(function () {
    Route::post('/momo/ipn', [PaymentController::class, 'momoIpn']);
    Route::get('/momo/callback', [PaymentController::class, 'momoCallback']);
    Route::get('/vnpay/ipn', [PaymentController::class, 'vnpayIpn']);
    Route::get('/vnpay/callback', [PaymentController::class, 'vnpayCallback']);

    Route::get('/{orderId}/status', [PaymentController::class, 'getPaymentStatus'])->whereNumber('orderId');
    Route::post('/{orderId}/momo', [PaymentController::class, 'payment_momo'])->whereNumber('orderId');
    Route::post('/{orderId}/vnpay', [PaymentController::class, 'payment_vnpay'])->whereNumber('orderId');
});

Route::prefix('internal/orders')->group(function () {
    Route::get('/{orderId}/verify-purchase', [OrderController::class, 'verifyPurchase'])->whereNumber('orderId');
});
