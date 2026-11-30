"""Lightweight CORS middleware cho After-Sales & Feedback Service.

Đọc danh sách origin cho phép từ settings.CORS_ORIGINS (biến môi trường CORS_ORIGINS)
để trình duyệt Frontend gọi trực tiếp tới /api/v1/* kèm các header X-User-Id / X-User-Role.
"""

from __future__ import annotations

from django.conf import settings
from django.http import HttpResponse

ALLOWED_METHODS = "GET, POST, PUT, DELETE, OPTIONS, HEAD"
ALLOWED_HEADERS = "Content-Type, Authorization, Accept, X-User-Id, X-User-Role"


class CorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def _is_origin_allowed(self, origin: str) -> bool:
        allowed_origins = getattr(settings, "CORS_ORIGINS", [])
        return "*" in allowed_origins or origin in allowed_origins

    def _apply_cors_headers(self, response, origin: str | None) -> None:
        if not origin or not self._is_origin_allowed(origin):
            return
        response["Access-Control-Allow-Origin"] = origin
        response["Access-Control-Allow-Credentials"] = "true"
        response["Access-Control-Allow-Methods"] = ALLOWED_METHODS
        response["Access-Control-Allow-Headers"] = ALLOWED_HEADERS
        response["Access-Control-Max-Age"] = "86400"

        existing_vary = response.get("Vary")
        if existing_vary:
            vary_parts = [part.strip() for part in existing_vary.split(",") if part.strip()]
            if "Origin" not in vary_parts:
                response["Vary"] = f"{existing_vary}, Origin"
        else:
            response["Vary"] = "Origin"

    def __call__(self, request):
        origin = request.headers.get("Origin")

        # Phản hồi trực tiếp CORS preflight request
        if request.method == "OPTIONS" and origin and request.headers.get("Access-Control-Request-Method"):
            response = HttpResponse(status=204)
            self._apply_cors_headers(response, origin)
            return response

        response = self.get_response(request)
        self._apply_cors_headers(response, origin)
        return response
