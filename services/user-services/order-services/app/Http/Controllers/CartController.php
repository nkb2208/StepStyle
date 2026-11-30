<?php

namespace App\Http\Controllers;

use App\Models\Cart;
use App\Models\CartItem;
use App\Services\IamAuthService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CartController extends Controller
{
    public function __construct(private readonly IamAuthService $iamAuth)
    {
    }

    /**
     * Thêm sản phẩm vào giỏ hàng (không trừ tồn kho, chỉ kiểm tra đủ tồn kho).
     * Dùng Transaction + lockForUpdate để tránh mất số lượng hoặc trùng bản ghi khi gửi đồng thời.
     */
    public function addToCart(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $request->validate([
            'ma_nguoi_dung' => 'nullable|integer|min:1',
            'ma_bien_the'   => 'required|integer|min:1',
            'so_luong'      => 'required|integer|min:1',
        ]);

        [$userId, $ownerError] = $this->resolveAuthorizedUserId(
            $request,
            $this->iamAuth,
            $authUser,
            null,
            'Không thể xác định người dùng sở hữu giỏ hàng.'
        );
        if ($ownerError) {
            return $ownerError;
        }

        $variantId = (int) $request->input('ma_bien_the');
        $quantity = (int) $request->input('so_luong');

        DB::beginTransaction();

        try {
            $variant = DB::table('bienthesanpham')
                ->where('ma_bien_the', $variantId)
                ->lockForUpdate()
                ->first(['ma_bien_the', 'so_luong_kho']);

            if (!$variant) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Biến thể sản phẩm không tồn tại.',
                ], 404);
            }

            $cart = $this->findOrCreateCartLocked($userId);

            $existingItem = DB::table('chitietgiohang')
                ->where('ma_gio_hang', $cart->ma_gio_hang)
                ->where('ma_bien_the', $variantId)
                ->lockForUpdate()
                ->first();

            $newQuantity = $existingItem
                ? ((int) $existingItem->so_luong + $quantity)
                : $quantity;

            if ($newQuantity > (int) $variant->so_luong_kho) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => "Số lượng vượt quá tồn kho hiện có ({$variant->so_luong_kho}).",
                ], 409);
            }

            if ($existingItem) {
                DB::table('chitietgiohang')
                    ->where('ma_gio_hang', $cart->ma_gio_hang)
                    ->where('ma_bien_the', $variantId)
                    ->update(['so_luong' => $newQuantity]);
            } else {
                CartItem::create([
                    'ma_gio_hang' => $cart->ma_gio_hang,
                    'ma_bien_the' => $variantId,
                    'so_luong'    => $quantity,
                    'ngay_them'   => now(),
                ]);
            }

            $cart->update(['ngay_cap_nhat' => now()]);
            DB::commit();

            return response()->json([
                'status'  => 'success',
                'message' => 'Đã thêm sản phẩm vào giỏ hàng!',
                'cart_id' => $cart->ma_gio_hang,
            ], 200);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể thêm sản phẩm vào giỏ hàng. Vui lòng thử lại.',
            ], 500);
        }
    }

    public function getMyCart(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $userId = $authUser['ma_nguoi_dung'] ?? null;
        if ($userId === null) {
            return response()->json([
                'status'  => 'success',
                'message' => 'Gio hang trong',
                'data'    => null,
            ], 200);
        }

        return $this->cartJsonResponse((int) $userId);
    }

    public function getCart(Request $request, $userID)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        if (!is_numeric($userID) || (int) $userID <= 0) {
            return response()->json([
                'status'  => 'error',
                'message' => 'Mã người dùng không hợp lệ.',
            ], 422);
        }

        [$userId, $ownerError] = $this->resolveAuthorizedUserId($request, $this->iamAuth, $authUser, (int) $userID);
        if ($ownerError) {
            return $ownerError;
        }

        return $this->cartJsonResponse($userId);
    }

    public function updateQuantity(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $request->validate([
            'ma_nguoi_dung' => 'nullable|integer|min:1',
            'ma_bien_the'   => 'required|integer|min:1',
            'so_luong'      => 'required|integer|min:1',
        ]);

        [$userId, $ownerError] = $this->resolveAuthorizedUserId(
            $request,
            $this->iamAuth,
            $authUser,
            null,
            'Không thể xác định người dùng sở hữu giỏ hàng.'
        );
        if ($ownerError) {
            return $ownerError;
        }

        $variantId = (int) $request->input('ma_bien_the');
        $newQuantity = (int) $request->input('so_luong');

        DB::beginTransaction();

        try {
            $variant = DB::table('bienthesanpham')
                ->where('ma_bien_the', $variantId)
                ->lockForUpdate()
                ->first(['ma_bien_the', 'so_luong_kho']);

            if (!$variant) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Biến thể sản phẩm không tồn tại.',
                ], 404);
            }

            if ($newQuantity > (int) $variant->so_luong_kho) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => "Số lượng vượt quá tồn kho hiện có ({$variant->so_luong_kho}).",
                ], 409);
            }

            $cart = Cart::where('ma_nguoi_dung', $userId)->lockForUpdate()->first();
            if (!$cart) {
                DB::rollBack();
                return response()->json(['message' => 'Khong tim thay gio hang'], 404);
            }

            $exists = DB::table('chitietgiohang')
                ->where('ma_gio_hang', $cart->ma_gio_hang)
                ->where('ma_bien_the', $variantId)
                ->lockForUpdate()
                ->exists();

            if (!$exists) {
                DB::rollBack();
                return response()->json(['message' => 'San pham khong co trong gio hang'], 404);
            }

            DB::table('chitietgiohang')
                ->where('ma_gio_hang', $cart->ma_gio_hang)
                ->where('ma_bien_the', $variantId)
                ->update(['so_luong' => $newQuantity]);

            $cart->update(['ngay_cap_nhat' => now()]);
            DB::commit();

            return response()->json([
                'message'      => 'Da cap nhat san pham trong gio hang',
                'ma_bien_the'  => $variantId,
                'so_luong_moi' => $newQuantity,
            ], 200);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể cập nhật số lượng giỏ hàng.',
            ], 500);
        }
    }

    public function deleteItem(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $request->validate([
            'ma_nguoi_dung' => 'nullable|integer|min:1',
            'ma_bien_the'   => 'required|integer|min:1',
        ]);

        [$userId, $ownerError] = $this->resolveAuthorizedUserId(
            $request,
            $this->iamAuth,
            $authUser,
            null,
            'Không thể xác định người dùng sở hữu giỏ hàng.'
        );
        if ($ownerError) {
            return $ownerError;
        }

        $cart = Cart::where('ma_nguoi_dung', $userId)->first();
        if (!$cart) {
            return response()->json(['message' => 'Khong tim thay gio hang'], 404);
        }

        $deleted = DB::table('chitietgiohang')
            ->where('ma_gio_hang', $cart->ma_gio_hang)
            ->where('ma_bien_the', (int) $request->input('ma_bien_the'))
            ->delete();

        if ($deleted === 0) {
            return response()->json(['message' => 'San pham khong co trong gio hang'], 404);
        }

        $cart->update(['ngay_cap_nhat' => now()]);

        return response()->json(['message' => 'Da xoa san pham thanh cong'], 200);
    }

    private function cartJsonResponse(int $userId)
    {
        $cart = Cart::with('items')->where('ma_nguoi_dung', $userId)->first();

        if (!$cart) {
            return response()->json([
                'status'  => 'success',
                'message' => 'Gio hang trong',
                'data'    => null,
            ], 200);
        }

        return response()->json([
            'status' => 'success',
            'data'   => $cart,
        ], 200);
    }

    private function findOrCreateCartLocked(int $userId): Cart
    {
        $cart = Cart::where('ma_nguoi_dung', $userId)->lockForUpdate()->first();
        if ($cart) {
            return $cart;
        }

        DB::table('giohang')->insertOrIgnore([
            'ma_nguoi_dung' => $userId,
            'ngay_cap_nhat' => now(),
        ]);

        return Cart::where('ma_nguoi_dung', $userId)->lockForUpdate()->firstOrFail();
    }
}
