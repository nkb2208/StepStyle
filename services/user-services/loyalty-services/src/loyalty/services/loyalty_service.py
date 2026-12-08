from __future__ import annotations

import hashlib
import hmac
import logging
import re
import time
import uuid
from collections.abc import Mapping
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from loyalty.config import get_settings
from loyalty.errors import ApiError, bad_request, conflict, not_found
from loyalty.models import (
    GiaoDichVip,
    GoiVip,
    HangThanhVien,
    ThanhVien,
    TrangThaiGiaoDich,
)
from loyalty.schemas import MembershipOut, MomoPaymentOut, VipBenefitsOut, VipPackageOut
from loyalty.security import CurrentUser

logger = logging.getLogger("loyalty.vip")

STANDARD = "STANDARD"
MOMO_METHOD = "MOMO"
MOMO_RESULT_USER_CANCELLED = 1006
MOMO_REQUIRED_CALLBACK_FIELDS = (
    "partnerCode",
    "orderId",
    "requestId",
    "amount",
    "orderInfo",
    "orderType",
    "transId",
    "resultCode",
    "message",
    "payType",
    "responseTime",
    "signature",
)


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class LoyaltyService:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def _tier_by_code(self, ma: str) -> HangThanhVien:
        tier = (
            await self._s.execute(select(HangThanhVien).where(HangThanhVien.ma_hang == ma))
        ).scalar_one_or_none()
        if tier is None:
            raise ApiError(500, "TIER_MISSING", f"Chưa cấu hình hạng {ma}")
        return tier

    async def _get_or_create_member(self, user_id: str) -> ThanhVien:
        member = await self._s.get(ThanhVien, user_id)
        if member is None:
            base = await self._tier_by_code(STANDARD)
            member = ThanhVien(auth_user_id=user_id, hang_id=base.id, tong_diem=0)
            self._s.add(member)
            await self._s.flush()
        return member

    async def _effective(self, user_id: str) -> tuple[ThanhVien, HangThanhVien, bool]:
        """Trả về (member, hạng đang hiệu lực, còn hạn?).

        Hạng khác STANDARD mà hết hạn (hoặc không có ngày hết hạn) thì rơi về STANDARD.
        """
        member = await self._get_or_create_member(user_id)
        tier = await self._s.get(HangThanhVien, member.hang_id)
        base = await self._tier_by_code(STANDARD)
        if tier.id == base.id:
            return member, tier, True
        if member.ngay_het_han is None or member.ngay_het_han < utcnow():
            return member, base, False
        return member, tier, True

    async def get_membership(self, user: CurrentUser) -> MembershipOut:
        member, tier, active = await self._effective(user.sub)
        return MembershipOut(
            ma_hang=tier.ma_hang,
            ten_hang=tier.ten_hang,
            phan_tram_giam=tier.phan_tram_giam,
            mien_phi_van_chuyen=tier.mien_phi_van_chuyen,
            tong_diem=member.tong_diem,
            ngay_het_han=member.ngay_het_han,
            con_han=active,
        )

    async def get_benefits(self, user_id: str) -> VipBenefitsOut:
        member, tier, _ = await self._effective(user_id)
        return VipBenefitsOut(
            user_id=user_id,
            tier=tier.ma_hang,
            tier_name=tier.ten_hang,
            discount_percent=tier.phan_tram_giam,
            free_shipping=tier.mien_phi_van_chuyen,
            expires_at=member.ngay_het_han if tier.ma_hang != STANDARD else None,
        )
    
    # ── Gói VIP ────────────────────────────────────────────────────────────
    async def list_packages(self) -> list[VipPackageOut]:
        rows = await self._s.execute(
            select(GoiVip, HangThanhVien.ma_hang)
            .join(HangThanhVien, HangThanhVien.id == GoiVip.hang_id)
            .where(GoiVip.dang_ban.is_(True))
            .order_by(GoiVip.gia)
        )
        return [
            VipPackageOut(id=p.id, ten_goi=p.ten_goi, gia=p.gia, so_ngay=p.so_ngay, ma_hang=ma)
            for p, ma in rows.all()
        ]

    async def purchase(
        self,
        user: CurrentUser,
        goi_id: int,
        phuong_thuc_thanh_toan: str = MOMO_METHOD,
    ) -> GiaoDichVip:
        method = (phuong_thuc_thanh_toan or "").strip().upper()
        if method != MOMO_METHOD:
            raise bad_request(
                "UNSUPPORTED_PAYMENT_METHOD",
                "Mua gói VIP chỉ hỗ trợ thanh toán qua Ví điện tử MoMo",
            )

        pkg = await self._s.get(GoiVip, goi_id)
        if pkg is None or not pkg.dang_ban:
            raise not_found("Gói VIP")

        _, current, active = await self._effective(user.sub)
        target = await self._s.get(HangThanhVien, pkg.hang_id)
        if active and current.cap_do > target.cap_do:
            raise conflict("HIGHER_TIER_ACTIVE", "Bạn đang có hạng cao hơn gói này")

        txn = GiaoDichVip(
            ma_giao_dich=f"VIP{uuid.uuid4().hex[:20].upper()}",
            auth_user_id=user.sub,
            goi_id=pkg.id,
            so_tien=pkg.gia,
            phuong_thuc_thanh_toan=MOMO_METHOD,
            trang_thai=TrangThaiGiaoDich.PENDING.value,
            ngay_tao=utcnow(),
        )
        self._s.add(txn)
        await self._s.flush()
        return txn

    async def list_transactions(self, user: CurrentUser) -> list[GiaoDichVip]:
        rows = await self._s.execute(
            select(GiaoDichVip)
            .where(GiaoDichVip.auth_user_id == user.sub)
            .order_by(GiaoDichVip.id.desc())
        )
        return list(rows.scalars().all())

    async def create_momo_payment(
        self,
        user: CurrentUser,
        ma_giao_dich: str,
        request_type: str = "captureWallet",
    ) -> MomoPaymentOut:
        txn = (
            await self._s.execute(
                select(GiaoDichVip).where(GiaoDichVip.ma_giao_dich == ma_giao_dich)
            )
        ).scalar_one_or_none()
        if txn is None or txn.auth_user_id != user.sub:
            raise not_found("Giao dịch")

        if txn.phuong_thuc_thanh_toan != MOMO_METHOD:
            raise bad_request(
                "UNSUPPORTED_PAYMENT_METHOD",
                "Giao dịch này không sử dụng phương thức MoMo",
            )
        if txn.trang_thai == TrangThaiGiaoDich.SUCCESS.value:
            raise conflict("ALREADY_PAID", "Giao dịch này đã được thanh toán thành công")
        if txn.trang_thai != TrangThaiGiaoDich.PENDING.value:
            raise bad_request(
                "TXN_NOT_PAYABLE",
                f"Giao dịch đang ở trạng thái {txn.trang_thai}",
            )
        if txn.so_tien <= 0:
            raise bad_request("INVALID_AMOUNT", "Số tiền thanh toán không hợp lệ")

        pkg = await self._s.get(GoiVip, txn.goi_id)
        if pkg is None or not pkg.dang_ban:
            raise not_found("Gói VIP")
        _, current, active = await self._effective(user.sub)
        target = await self._s.get(HangThanhVien, pkg.hang_id)
        if active and current.cap_do > target.cap_do:
            raise conflict("HIGHER_TIER_ACTIVE", "Bạn đang có hạng cao hơn gói này")

        settings = get_settings()
        partner_code = settings.momo_partner_code.strip()
        access_key = settings.momo_access_key.strip()
        secret_key = settings.momo_secret_key.strip()
        endpoint = settings.momo_endpoint.strip()
        if not partner_code or not access_key or not secret_key or not endpoint:
            raise ApiError(
                500,
                "GATEWAY_NOT_CONFIGURED",
                "Cổng thanh toán MoMo chưa được cấu hình đầy đủ",
            )

        momo_order_id = f"{txn.ma_giao_dich}_{int(time.time())}"
        request_id = momo_order_id
        amount_int = int(txn.so_tien)
        order_info = f"Thanh toan goi VIP {txn.ma_giao_dich}"
        base_url = settings.loyalty_service_url.rstrip("/")
        redirect_url = f"{base_url}/api/v1/vip/payments/momo/callback"
        ipn_url = f"{base_url}/api/v1/vip/payments/momo/ipn"
        extra_data = ""
        req_type = (request_type or "captureWallet").strip() or "captureWallet"

        raw_hash = (
            f"accessKey={access_key}"
            f"&amount={amount_int}"
            f"&extraData={extra_data}"
            f"&ipnUrl={ipn_url}"
            f"&orderId={momo_order_id}"
            f"&orderInfo={order_info}"
            f"&partnerCode={partner_code}"
            f"&redirectUrl={redirect_url}"
            f"&requestId={request_id}"
            f"&requestType={req_type}"
        )
        signature = hmac.new(
            secret_key.encode("utf-8"),
            raw_hash.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        payload = {
            "partnerCode": partner_code,
            "partnerName": "StepStyle Store",
            "storeId": "StepStyle",
            "requestId": request_id,
            "amount": amount_int,
            "orderId": momo_order_id,
            "orderInfo": order_info,
            "redirectUrl": redirect_url,
            "ipnUrl": ipn_url,
            "lang": "vi",
            "extraData": extra_data,
            "requestType": req_type,
            "signature": signature,
        }

        try:
            async with httpx.AsyncClient(
                timeout=settings.momo_timeout_seconds,
                verify=settings.momo_verify_ssl,
            ) as client:
                resp = await client.post(endpoint, json=payload)
        except httpx.HTTPError as exc:
            raise ApiError(
                502,
                "MOMO_CONNECTION_ERROR",
                f"Lỗi kết nối đến cổng thanh toán MoMo: {exc}",
            ) from exc

        try:
            result = resp.json()
        except ValueError:
            result = {}

        pay_url = result.get("payUrl") if isinstance(result, dict) else None
        if isinstance(pay_url, str) and pay_url.strip():
            return MomoPaymentOut(
                ma_giao_dich=txn.ma_giao_dich,
                payUrl=pay_url.strip(),
                orderId=momo_order_id,
                requestId=request_id,
            )

        err_msg = (
            result.get("message")
            if isinstance(result, dict) and result.get("message")
            else f"Cổng MoMo từ chối kết nối (HTTP {resp.status_code})"
        )
        raise ApiError(400, "MOMO_REJECTED", str(err_msg))

    async def verify_momo_payment(self, data: Mapping[str, Any]) -> dict[str, Any]:
        for field in MOMO_REQUIRED_CALLBACK_FIELDS:
            val = data.get(field)
            if val is None or str(val) == "":
                return {
                    "ok": False,
                    "http": 400,
                    "code": "MISSING_PARAMETERS",
                    "redirect_status": "invalid",
                    "message": f"Thiếu tham số bắt buộc từ MoMo: {field}.",
                }

        settings = get_settings()
        configured_partner = settings.momo_partner_code.strip()
        access_key = settings.momo_access_key.strip()
        secret_key = settings.momo_secret_key.strip()
        if not configured_partner or not access_key or not secret_key:
            return {
                "ok": False,
                "http": 500,
                "code": "GATEWAY_NOT_CONFIGURED",
                "redirect_status": "invalid",
                "message": "Cấu hình MoMo trên máy chủ chưa đầy đủ.",
            }

        if str(data["partnerCode"]) != configured_partner:
            return {
                "ok": False,
                "http": 400,
                "code": "INVALID_PARTNER_CODE",
                "redirect_status": "invalid",
                "message": "PartnerCode MoMo không khớp.",
            }

        extra_data = str(data.get("extraData") or "")
        raw_hash = (
            f"accessKey={access_key}"
            f"&amount={data['amount']}"
            f"&extraData={extra_data}"
            f"&message={data['message']}"
            f"&orderId={data['orderId']}"
            f"&orderInfo={data['orderInfo']}"
            f"&orderType={data['orderType']}"
            f"&partnerCode={data['partnerCode']}"
            f"&payType={data['payType']}"
            f"&requestId={data['requestId']}"
            f"&responseTime={data['responseTime']}"
            f"&resultCode={data['resultCode']}"
            f"&transId={data['transId']}"
        )
        expected_signature = hmac.new(
            secret_key.encode("utf-8"),
            raw_hash.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(expected_signature, str(data["signature"])):
            logger.warning("MoMo VIP signature verification failed for orderId=%s", data["orderId"])
            return {
                "ok": False,
                "http": 400,
                "code": "INVALID_SIGNATURE",
                "redirect_status": "invalid",
                "message": "Chữ ký xác thực MoMo không hợp lệ.",
            }

        match = re.fullmatch(r"([A-Za-z0-9]+)(?:_\d+)?", str(data["orderId"]))
        if not match:
            return {
                "ok": False,
                "http": 400,
                "code": "INVALID_ORDER_ID",
                "redirect_status": "invalid",
                "message": "Mã giao dịch MoMo không đúng định dạng.",
            }

        try:
            paid_amount = int(str(data["amount"]))
            result_code = int(str(data["resultCode"]))
        except ValueError:
            return {
                "ok": False,
                "http": 400,
                "code": "INVALID_AMOUNT",
                "redirect_status": "invalid",
                "message": "Tham số số tiền hoặc mã kết quả MoMo không hợp lệ.",
            }

        ma_giao_dich = match.group(1)
        trans_id = str(data["transId"]).strip()

        txn = (
            await self._s.execute(
                select(GiaoDichVip)
                .where(GiaoDichVip.ma_giao_dich == ma_giao_dich)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if txn is None:
            return {
                "ok": False,
                "http": 404,
                "code": "TXN_NOT_FOUND",
                "ma_giao_dich": ma_giao_dich,
                "redirect_status": "failed",
                "message": "Không tìm thấy giao dịch VIP.",
            }

        if paid_amount != int(txn.so_tien):
            logger.warning(
                "MoMo VIP amount mismatch txn=%s expected=%s received=%s",
                ma_giao_dich,
                txn.so_tien,
                paid_amount,
            )
            return {
                "ok": False,
                "http": 400,
                "code": "INVALID_AMOUNT",
                "ma_giao_dich": ma_giao_dich,
                "redirect_status": "invalid",
                "message": "Số tiền thanh toán không khớp với giá trị gói VIP.",
            }

        if trans_id not in ("", "0"):
            dup = (
                await self._s.execute(
                    select(GiaoDichVip.id)
                    .where(
                        GiaoDichVip.ma_giao_dich != ma_giao_dich,
                        GiaoDichVip.ma_giao_dich_cong == trans_id,
                    )
                    .limit(1)
                )
            ).first()
            if dup is not None:
                return {
                    "ok": False,
                    "http": 409,
                    "code": "DUPLICATE_TRANSACTION",
                    "ma_giao_dich": ma_giao_dich,
                    "redirect_status": "invalid",
                    "message": "Mã giao dịch MoMo đã được sử dụng cho giao dịch khác.",
                }

        if txn.trang_thai == TrangThaiGiaoDich.SUCCESS.value:
            return {
                "ok": True,
                "http": 200,
                "code": "ALREADY_CONFIRMED",
                "ma_giao_dich": ma_giao_dich,
                "trang_thai": txn.trang_thai,
                "redirect_status": "success",
                "message": "Giao dịch VIP đã được xác nhận thanh toán trước đó.",
            }

        if result_code == 0:
            if txn.trang_thai != TrangThaiGiaoDich.PENDING.value:
                return {
                    "ok": False,
                    "http": 409,
                    "code": "TXN_NOT_PAYABLE",
                    "ma_giao_dich": ma_giao_dich,
                    "trang_thai": txn.trang_thai,
                    "redirect_status": "failed",
                    "message": f"Giao dịch đang ở trạng thái {txn.trang_thai}, không thể xác nhận.",
                }

            if trans_id:
                txn.ma_giao_dich_cong = trans_id
            await self.activate_transaction(txn)
            return {
                "ok": True,
                "http": 200,
                "code": "PAYMENT_CONFIRMED",
                "ma_giao_dich": ma_giao_dich,
                "trang_thai": txn.trang_thai,
                "redirect_status": "success",
                "message": "Xác nhận thanh toán MoMo cho gói VIP thành công.",
            }

        if txn.trang_thai == TrangThaiGiaoDich.PENDING.value:
            is_cancelled = result_code == MOMO_RESULT_USER_CANCELLED
            txn.trang_thai = (
                TrangThaiGiaoDich.CANCELLED.value
                if is_cancelled
                else TrangThaiGiaoDich.FAILED.value
            )
            if trans_id not in ("", "0"):
                txn.ma_giao_dich_cong = trans_id
            await self._s.flush()

        is_cancelled = result_code == MOMO_RESULT_USER_CANCELLED
        return {
            "ok": True,
            "http": 200,
            "code": "PAYMENT_CANCELLED" if is_cancelled else "PAYMENT_FAILED",
            "ma_giao_dich": ma_giao_dich,
            "trang_thai": txn.trang_thai,
            "redirect_status": "cancelled" if is_cancelled else "failed",
            "message": (
                "Người dùng đã hủy giao dịch MoMo."
                if is_cancelled
                else "Giao dịch MoMo không thành công."
            ),
        }

    async def activate_transaction(self, txn: GiaoDichVip) -> GiaoDichVip:
        """Idempotent: gọi nhiều lần cũng chỉ cộng quyền lợi một lần.

        Đây là điểm DUY NHẤT nâng hạng. Cổng thanh toán sau khi xác minh chữ ký
        callback/IPN sẽ gọi hàm này để kích hoạt gói VIP.
        """
        if txn.trang_thai == TrangThaiGiaoDich.SUCCESS.value:
            return txn
        if txn.trang_thai != TrangThaiGiaoDich.PENDING.value:
            raise bad_request("TXN_NOT_PAYABLE", f"Giao dịch đang ở trạng thái {txn.trang_thai}")

        pkg = await self._s.get(GoiVip, txn.goi_id)
        target = await self._s.get(HangThanhVien, pkg.hang_id)
        member, current, active = await self._effective(txn.auth_user_id)
        now = utcnow()

        if active and current.id == target.id and member.ngay_het_han:
            start = max(member.ngay_het_han, now)  # cùng hạng: gia hạn nối tiếp
        else:
            start = now
        member.hang_id = target.id
        member.ngay_het_han = start + timedelta(days=pkg.so_ngay)
        points_divisor = max(1, get_settings().points_per_vnd)
        member.tong_diem += txn.so_tien // points_divisor

        txn.trang_thai = TrangThaiGiaoDich.SUCCESS.value
        txn.ngay_thanh_toan = now
        await self._s.flush()
        return txn