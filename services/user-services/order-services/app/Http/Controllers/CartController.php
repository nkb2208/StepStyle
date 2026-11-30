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

    public function updateCartItem(Request $request)
    {
        [$authUser, $authError] = $this->authenticateUser($request, $this->iamAuth);
        if ($authError) {
            return $authError;
        }

        $request->validate([
            'ma_nguoi_dung'   => 'nullable|integer|min:1',
            'ma_bien_the'     => 'required|integer|min:1',
            'ma_bien_the_moi' => 'nullable|integer|min:1',
            'so_luong'        => 'required|integer|min:1',
            'kich_co'         => 'nullable|string|max:20',
            'mau_sac'         => 'nullable|string|max:50',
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

        $currentVariantId = (int) $request->input('ma_bien_the');
        $requestedNewVariantId = $request->filled('ma_bien_the_moi')
            ? (int) $request->input('ma_bien_the_moi')
            : null;
        $newQuantity = (int) $request->input('so_luong');
        $requestedSize = $request->filled('kich_co') ? trim((string) $request->input('kich_co')) : null;
        $requestedColor = $request->filled('mau_sac') ? trim((string) $request->input('mau_sac')) : null;

        DB::beginTransaction();

        try {
            $cart = Cart::where('ma_nguoi_dung', $userId)->lockForUpdate()->first();
            if (!$cart) {
                DB::rollBack();
                return response()->json(['message' => 'Khong tim thay gio hang'], 404);
            }

            $currentCartItem = DB::table('chitietgiohang')
                ->where('ma_gio_hang', $cart->ma_gio_hang)
                ->where('ma_bien_the', $currentVariantId)
                ->lockForUpdate()
                ->first();

            if (!$currentCartItem) {
                DB::rollBack();
                return response()->json(['message' => 'San pham khong co trong gio hang'], 404);
            }

            $currentVariant = DB::table('bienthesanpham')
                ->where('ma_bien_the', $currentVariantId)
                ->lockForUpdate()
                ->first(['ma_bien_the', 'ma_san_pham', 'kich_co', 'mau_sac', 'so_luong_kho']);

            if (!$currentVariant) {
                DB::rollBack();
                return response()->json([
                    'status'  => 'error',
                    'message' => 'Biến thể sản phẩm không tồn tại.',
                ], 404);
            }

            $targetVariant = $currentVariant;

            if ($requestedNewVariantId !== null && $requestedNewVariantId !== $currentVariantId) {
                $targetVariant = DB::table('bienthesanpham')
                    ->where('ma_bien_the', $requestedNewVariantId)
                    ->lockForUpdate()
                    ->first(['ma_bien_the', 'ma_san_pham', 'kich_co', 'mau_sac', 'so_luong_kho']);

                if (!$targetVariant) {
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => 'Biến thể sản phẩm mới không tồn tại.',
                    ], 404);
                }

                if ((int) $targetVariant->ma_san_pham !== (int) $currentVariant->ma_san_pham) {
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => 'Biến thể mới không thuộc cùng sản phẩm.',
                    ], 422);
                }
            } elseif ($requestedSize !== null || $requestedColor !== null) {
                $desiredSize = $requestedSize ?? (string) $currentVariant->kich_co;
                $desiredColor = $requestedColor ?? (string) $currentVariant->mau_sac;

                if ($desiredSize !== (string) $currentVariant->kich_co || $desiredColor !== (string) $currentVariant->mau_sac) {
                    $targetVariant = DB::table('bienthesanpham')
                        ->where('ma_san_pham', (int) $currentVariant->ma_san_pham)
                        ->where('kich_co', $desiredSize)
                        ->where('mau_sac', $desiredColor)
                        ->lockForUpdate()
                        ->first(['ma_bien_the', 'ma_san_pham', 'kich_co', 'mau_sac', 'so_luong_kho']);

                    if (!$targetVariant) {
                        DB::rollBack();
                        return response()->json([
                            'status'  => 'error',
                            'message' => "Không tìm thấy phân loại size {$desiredSize} - màu {$desiredColor} cho sản phẩm này.",
                        ], 404);
                    }
                }
            }

            $targetVariantId = (int) $targetVariant->ma_bien_the;
            $finalQuantity = $newQuantity;

            if ($targetVariantId === $currentVariantId) {
                if ($finalQuantity > (int) $targetVariant->so_luong_kho) {
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => "Số lượng vượt quá tồn kho hiện có ({$targetVariant->so_luong_kho}).",
                    ], 409);
                }

                DB::table('chitietgiohang')
                    ->where('ma_gio_hang', $cart->ma_gio_hang)
                    ->where('ma_bien_the', $currentVariantId)
                    ->update(['so_luong' => $finalQuantity]);
            } else {
                $existingTargetItem = DB::table('chitietgiohang')
                    ->where('ma_gio_hang', $cart->ma_gio_hang)
                    ->where('ma_bien_the', $targetVariantId)
                    ->lockForUpdate()
                    ->first();

                if ($existingTargetItem) {
                    $finalQuantity = (int) $existingTargetItem->so_luong + $newQuantity;
                }

                if ($finalQuantity > (int) $targetVariant->so_luong_kho) {
                    DB::rollBack();
                    return response()->json([
                        'status'  => 'error',
                        'message' => "Số lượng vượt quá tồn kho hiện có ({$targetVariant->so_luong_kho}).",
                    ], 409);
                }

                if ($existingTargetItem) {
                    DB::table('chitietgiohang')
                        ->where('ma_gio_hang', $cart->ma_gio_hang)
                        ->where('ma_bien_the', $targetVariantId)
                        ->update(['so_luong' => $finalQuantity]);

                    DB::table('chitietgiohang')
                        ->where('ma_gio_hang', $cart->ma_gio_hang)
                        ->where('ma_bien_the', $currentVariantId)
                        ->delete();
                } else {
                    DB::table('chitietgiohang')
                        ->where('ma_gio_hang', $cart->ma_gio_hang)
                        ->where('ma_bien_the', $currentVariantId)
                        ->update([
                            'ma_bien_the' => $targetVariantId,
                            'so_luong'    => $finalQuantity,
                        ]);
                }
            }

            $cart->update(['ngay_cap_nhat' => now()]);
            DB::commit();

            return response()->json([
                'status'         => 'success',
                'message'        => 'Da cap nhat san pham trong gio hang',
                'ma_bien_the_cu' => $currentVariantId,
                'ma_bien_the'    => $targetVariantId,
                'so_luong_moi'   => $finalQuantity,
                'kich_co'        => $targetVariant->kich_co,
                'mau_sac'        => $targetVariant->mau_sac,
            ], 200);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'status'  => 'error',
                'message' => 'Không thể cập nhật sản phẩm trong giỏ hàng.',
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
