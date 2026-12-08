"""Pydantic schemas (request / response) for the User Service."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


# ── Request bodies ───────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    """Tạo tài khoản quản trị viên mới."""

    ho_ten: str = Field(..., min_length=1, max_length=255, description="Họ và tên")
    email: EmailStr = Field(..., description="Email đăng nhập")
    mat_khau: str = Field(default="123456", min_length=4, max_length=128, description="Mật khẩu")
    so_dien_thoai: str | None = Field(None, max_length=20, description="Số điện thoại")


class UserUpdate(BaseModel):
    """Cập nhật thông tin quản trị viên hoặc khóa/mở khóa tài khoản."""

    ho_ten: str | None = Field(None, min_length=1, max_length=255, description="Họ và tên")
    so_dien_thoai: str | None = Field(None, max_length=20, description="Số điện thoại")
    kich_hoat: bool | None = Field(None, description="Trạng thái tài khoản (True: Hoạt động, False: Khóa)")


# ── Response bodies ──────────────────────────────────────────────────────────

class UserOut(BaseModel):
    """Thông tin người dùng đầy đủ — trả về cho quản trị viên."""

    model_config = {"from_attributes": True}

    id: int
    ho_ten: str
    email: str
    so_dien_thoai: str | None = None
    dia_chi: str | None = None
    vai_tro: str
    kich_hoat: bool
    ngay_tao: datetime
    ngay_cap_nhat: datetime


class UserListOut(BaseModel):
    """Danh sách người dùng có phân trang."""

    items: list[UserOut]
    total: int
    page: int
    page_size: int
