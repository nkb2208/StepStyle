<?php

namespace App\Http\Controllers;

use App\Services\IamAuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

abstract class Controller
{
    /**
     * Xác thực người dùng qua IAM Service.
     * Trả về mảng [user, null] nếu hợp lệ, hoặc [null, JsonResponse] nếu lỗi.
     */
    protected function authenticateUser(Request $request, IamAuthService $iamAuth): array
    {
        $auth = $iamAuth->authenticate($request);
        if (!$auth['ok']) {
            return [null, $iamAuth->errorResponse($auth)];
        }

        return [$auth['user'], null];
    }

    /**
     * Xác định mã người dùng mục tiêu và kiểm tra quyền sở hữu tài nguyên.
     */
    protected function resolveAuthorizedUserId(
        Request $request,
        IamAuthService $iamAuth,
        array $authUser,
        ?int $explicitUserId = null,
        string $missingMessage = 'Không thể xác định người dùng cho phiên đăng nhập này.'
    ): array {
        $targetUserId = $explicitUserId;

        if ($targetUserId === null) {
            $targetUserId = $request->filled('ma_nguoi_dung')
                ? (int) $request->input('ma_nguoi_dung')
                : (isset($authUser['ma_nguoi_dung']) ? (int) $authUser['ma_nguoi_dung'] : null);
        }

        if ($targetUserId === null || $targetUserId <= 0) {
            return [
                null,
                response()->json([
                    'status'  => 'error',
                    'message' => $missingMessage,
                ], 403),
            ];
        }

        $denied = $iamAuth->authorizeOwner($authUser, $targetUserId);
        if ($denied instanceof JsonResponse) {
            return [null, $denied];
        }

        return [$targetUserId, null];
    }
}
