"""Endpoints mua gói VIP: /vip/..."""

from __future__ import annotations

from urllib.parse import urlencode

from fastapi import APIRouter, Body, Depends, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from loyalty.config import get_settings
from loyalty.db import get_session
from loyalty.schemas import (
    MomoPaymentIn,
    MomoPaymentOut,
    PurchaseIn,
    TransactionOut,
    VipPackageOut,
)
from loyalty.security import CurrentUser, get_current_user
from loyalty.services.loyalty_service import LoyaltyService

router = APIRouter(prefix="/vip", tags=["vip"])


def get_service(session: AsyncSession = Depends(get_session)) -> LoyaltyService:
    return LoyaltyService(session)


@router.get("/packages", response_model=list[VipPackageOut], summary="Các gói VIP đang bán")
async def list_packages(
    _user: CurrentUser = Depends(get_current_user),
    svc: LoyaltyService = Depends(get_service),
):
    return await svc.list_packages()


@router.post("/purchase", response_model=TransactionOut, status_code=201, summary="Mua gói VIP")
async def purchase(
    body: PurchaseIn,
    user: CurrentUser = Depends(get_current_user),
    svc: LoyaltyService = Depends(get_service),
):
    return await svc.purchase(user, body.goi_id, body.phuong_thuc_thanh_toan)


@router.get("/transactions", response_model=list[TransactionOut], summary="Lịch sử mua VIP")
async def list_transactions(
    user: CurrentUser = Depends(get_current_user),
    svc: LoyaltyService = Depends(get_service),
):
    return await svc.list_transactions(user)


@router.post(
    "/transactions/{ma_giao_dich}/momo",
    response_model=MomoPaymentOut,
    summary="Tạo giao dịch thanh toán MoMo TestPay cho gói VIP",
)
async def create_momo_payment(
    ma_giao_dich: str,
    body: MomoPaymentIn | None = Body(default=None),
    user: CurrentUser = Depends(get_current_user),
    svc: LoyaltyService = Depends(get_service),
):
    request_type = body.requestType if body else "captureWallet"
    return await svc.create_momo_payment(user, ma_giao_dich, request_type)


@router.get(
    "/payments/momo/callback",
    summary="Callback redirect từ cổng MoMo sau khi thanh toán gói VIP",
)
async def momo_callback(
    request: Request,
    svc: LoyaltyService = Depends(get_service),
):
    verification = await svc.verify_momo_payment(dict(request.query_params))
    frontend_url = get_settings().frontend_url.rstrip("/")
    query_dict = {
        k: v
        for k, v in {
            "vipPayment": verification.get("redirect_status"),
            "gateway": "momo",
            "txn": verification.get("ma_giao_dich"),
            "code": verification.get("code"),
        }.items()
        if v is not None and v != ""
    }
    return RedirectResponse(
        url=f"{frontend_url}/profile?{urlencode(query_dict)}",
        status_code=302,
    )


@router.post(
    "/payments/momo/ipn",
    summary="Webhook IPN từ cổng MoMo xác nhận thanh toán gói VIP",
)
async def momo_ipn(
    request: Request,
    svc: LoyaltyService = Depends(get_service),
):
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        payload = {}

    verification = await svc.verify_momo_payment(payload)
    return JSONResponse(
        status_code=verification["http"],
        content={
            "status": "success" if verification["ok"] else "error",
            "code": verification["code"],
            "resultCode": 0 if verification["ok"] else 1,
            "message": verification["message"],
            "ma_giao_dich": verification.get("ma_giao_dich"),
            "trang_thai": verification.get("trang_thai"),
        },
    )