"""Test hạng thành viên và luồng mua gói VIP qua MoMo TestPay."""

from __future__ import annotations

import hashlib
import hmac
import sqlite3
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx

PACKAGES = "/api/v1/vip/packages"
PURCHASE = "/api/v1/vip/purchase"
TXNS = "/api/v1/vip/transactions"
MOMO_CALLBACK = "/api/v1/vip/payments/momo/callback"
MOMO_IPN = "/api/v1/vip/payments/momo/ipn"
MEMBERSHIP = "/api/v1/users/me/membership"
DB_FILE = Path(__file__).resolve().parent / ".tmp" / "test.db"

MOMO_PARTNER_CODE = "MOMOBKUN20180529"
MOMO_ACCESS_KEY = "klm05TvNBzhg7h7j"
MOMO_SECRET_KEY = "at67qH6mk8w5Y1nAyMoYKMWACiEi2bsa"


def _package_id(client, ma_hang: str) -> int:
    for p in client.get(PACKAGES).json():
        if p["ma_hang"] == ma_hang:
            return p["id"]
    raise AssertionError(f"Không thấy gói {ma_hang}")


def _sign_momo_response(params: dict) -> dict:
    data = {**params}
    raw_hash = (
        f"accessKey={MOMO_ACCESS_KEY}"
        f"&amount={data['amount']}"
        f"&extraData={data.get('extraData', '')}"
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
    data["signature"] = hmac.new(
        MOMO_SECRET_KEY.encode("utf-8"),
        raw_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return data


def _build_momo_payload(
    ma_giao_dich: str,
    amount: int,
    *,
    result_code: int = 0,
    trans_id: str = "2900012345",
    partner_code: str = MOMO_PARTNER_CODE,
) -> dict:
    order_id = f"{ma_giao_dich}_1733590000"
    return _sign_momo_response(
        {
            "partnerCode": partner_code,
            "orderId": order_id,
            "requestId": order_id,
            "amount": amount,
            "orderInfo": f"Thanh toan goi VIP {ma_giao_dich}",
            "orderType": "momo_wallet",
            "transId": trans_id,
            "resultCode": result_code,
            "message": "Successful." if result_code == 0 else "Failed.",
            "payType": "qr",
            "responseTime": "1733590010000",
            "extraData": "",
        }
    )


def _buy_and_pay_momo(client, ma_hang: str, trans_id: str | None = None) -> dict:
    txn = client.post(
        PURCHASE,
        json={"goi_id": _package_id(client, ma_hang), "phuong_thuc_thanh_toan": "MOMO"},
    ).json()
    tid = trans_id or f"MOMO_{txn['ma_giao_dich']}"
    payload = _build_momo_payload(txn["ma_giao_dich"], txn["so_tien"], result_code=0, trans_id=tid)
    r = client.post(MOMO_IPN, json=payload)
    assert r.status_code == 200
    assert r.json()["code"] == "PAYMENT_CONFIRMED"
    txns = client.get(TXNS).json()
    return next(t for t in txns if t["ma_giao_dich"] == txn["ma_giao_dich"])


def _expire_membership(sub: str) -> None:
    """Đẩy ngày hết hạn về quá khứ bằng cách sửa thẳng file SQLite của test."""
    conn = sqlite3.connect(DB_FILE)
    try:
        conn.execute(
            "UPDATE thanh_vien SET ngay_het_han = '2000-01-01 00:00:00.000000' "
            "WHERE auth_user_id = ?",
            (sub,),
        )
        conn.commit()
    finally:
        conn.close()


def test_default_membership_is_standard(client, login_as):
    login_as("u-vip-default")
    body = client.get(MEMBERSHIP).json()
    assert body["ma_hang"] == "STANDARD"
    assert body["phan_tram_giam"] == 0
    assert body["con_han"] is True


def test_packages_are_seeded(client, login_as):
    login_as("u-vip-pkg")
    packages = client.get(PACKAGES).json()
    assert len(packages) == 3
    assert {p["ma_hang"] for p in packages} == {"SILVER", "GOLD", "PLATINUM"}


def test_purchase_creates_pending_with_price_from_db_and_momo_method(client, login_as):
    login_as("u-vip-buy")
    gold = _package_id(client, "GOLD")
    r = client.post(PURCHASE, json={"goi_id": gold, "so_tien": 1})
    assert r.status_code == 201
    body = r.json()
    assert body["trang_thai"] == "PENDING"
    assert body["so_tien"] == 249000
    assert body["phuong_thuc_thanh_toan"] == "MOMO"
    assert body["ma_giao_dich_cong"] is None


def test_purchase_rejects_non_momo_payment_method(client, login_as):
    login_as("u-vip-bad-method")
    gold = _package_id(client, "GOLD")
    for method in ("COD", "VNPAY", "BANK_TRANSFER"):
        r = client.post(
            PURCHASE,
            json={"goi_id": gold, "phuong_thuc_thanh_toan": method},
        )
        assert r.status_code == 400
        assert r.json()["error"]["code"] == "UNSUPPORTED_PAYMENT_METHOD"


def test_mock_pay_endpoint_removed(client, login_as):
    login_as("u-vip-no-mock")
    txn = client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")}).json()
    r = client.post(f"{TXNS}/{txn['ma_giao_dich']}/mock-pay")
    assert r.status_code == 404


def test_create_momo_payment_returns_signed_pay_url(client, login_as, monkeypatch):
    login_as("u-vip-momo-create")
    txn = client.post(
        PURCHASE,
        json={"goi_id": _package_id(client, "GOLD"), "phuong_thuc_thanh_toan": "MOMO"},
    ).json()

    captured = {}

    async def fake_post(self, url, json=None, **kwargs):
        captured["url"] = url
        captured["json"] = json
        return httpx.Response(
            200,
            json={"resultCode": 0, "payUrl": "https://test-payment.momo.vn/v2/gateway/pay?t=abc"},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    r = client.post(f"{TXNS}/{txn['ma_giao_dich']}/momo")
    assert r.status_code == 200
    body = r.json()
    assert body["ma_giao_dich"] == txn["ma_giao_dich"]
    assert body["payUrl"] == "https://test-payment.momo.vn/v2/gateway/pay?t=abc"
    assert captured["url"] == "https://test-payment.momo.vn/v2/gateway/api/create"
    assert captured["json"]["amount"] == 249000
    assert captured["json"]["partnerCode"] == MOMO_PARTNER_CODE
    assert captured["json"]["redirectUrl"] == "http://localhost:8002/api/v1/vip/payments/momo/callback"
    assert captured["json"]["ipnUrl"] == "http://localhost:8002/api/v1/vip/payments/momo/ipn"
    assert captured["json"]["requestType"] == "captureWallet"
    assert len(captured["json"]["signature"]) == 64


def test_momo_callback_activates_vip_and_redirects(client, login_as):
    login_as("u-vip-callback")
    txn = client.post(PURCHASE, json={"goi_id": _package_id(client, "GOLD")}).json()
    params = _build_momo_payload(
        txn["ma_giao_dich"],
        txn["so_tien"],
        result_code=0,
        trans_id="CB_TRANS_001",
    )

    r = client.get(MOMO_CALLBACK, params=params, follow_redirects=False)
    assert r.status_code == 302
    loc = urlparse(r.headers["location"])
    qs = parse_qs(loc.query)
    assert loc.path == "/profile"
    assert qs["vipPayment"] == ["success"]
    assert qs["gateway"] == ["momo"]
    assert qs["txn"] == [txn["ma_giao_dich"]]
    assert qs["code"] == ["PAYMENT_CONFIRMED"]

    m = client.get(MEMBERSHIP).json()
    assert m["ma_hang"] == "GOLD"
    assert m["phan_tram_giam"] == 10
    assert m["mien_phi_van_chuyen"] is True
    assert m["tong_diem"] == 249
    assert m["con_han"] is True

    txns = client.get(TXNS).json()
    assert txns[0]["trang_thai"] == "SUCCESS"
    assert txns[0]["ma_giao_dich_cong"] == "CB_TRANS_001"
    assert txns[0]["ngay_thanh_toan"] is not None


def test_paying_twice_via_momo_is_idempotent(client, login_as):
    login_as("u-vip-idem")
    txn = _buy_and_pay_momo(client, "GOLD", trans_id="IDEM_TRANS_001")
    before = client.get(MEMBERSHIP).json()

    payload = _build_momo_payload(
        txn["ma_giao_dich"],
        txn["so_tien"],
        result_code=0,
        trans_id="IDEM_TRANS_001",
    )
    again = client.post(MOMO_IPN, json=payload)
    assert again.status_code == 200
    assert again.json()["code"] == "ALREADY_CONFIRMED"

    after = client.get(MEMBERSHIP).json()
    assert after["tong_diem"] == before["tong_diem"] == 249
    assert after["ngay_het_han"] == before["ngay_het_han"]


def test_momo_verification_rejects_bad_signature_partner_amount_and_duplicate_trans(client, login_as):
    login_as("u-vip-sec")
    txn1 = client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")}).json()
    txn2 = client.post(PURCHASE, json={"goi_id": _package_id(client, "GOLD")}).json()

    # 1. Invalid signature
    bad_sig = _build_momo_payload(txn1["ma_giao_dich"], txn1["so_tien"], trans_id="SEC_1")
    bad_sig["signature"] = "0" * 64
    r_sig = client.post(MOMO_IPN, json=bad_sig)
    assert r_sig.status_code == 400
    assert r_sig.json()["code"] == "INVALID_SIGNATURE"

    # 2. Wrong partnerCode
    bad_partner = _build_momo_payload(
        txn1["ma_giao_dich"],
        txn1["so_tien"],
        trans_id="SEC_2",
        partner_code="OTHER_PARTNER",
    )
    r_partner = client.post(MOMO_IPN, json=bad_partner)
    assert r_partner.status_code == 400
    assert r_partner.json()["code"] == "INVALID_PARTNER_CODE"

    # 3. Amount mismatch
    bad_amt = _build_momo_payload(txn1["ma_giao_dich"], 1000, trans_id="SEC_3")
    r_amt = client.post(MOMO_IPN, json=bad_amt)
    assert r_amt.status_code == 400
    assert r_amt.json()["code"] == "INVALID_AMOUNT"

    # 4. Duplicate transId across transactions
    ok_payload = _build_momo_payload(txn1["ma_giao_dich"], txn1["so_tien"], trans_id="DUP_TRANS_99")
    assert client.post(MOMO_IPN, json=ok_payload).status_code == 200

    dup_payload = _build_momo_payload(txn2["ma_giao_dich"], txn2["so_tien"], trans_id="DUP_TRANS_99")
    r_dup = client.post(MOMO_IPN, json=dup_payload)
    assert r_dup.status_code == 409
    assert r_dup.json()["code"] == "DUPLICATE_TRANSACTION"


def test_momo_cancelled_and_failed_callbacks_do_not_upgrade(client, login_as):
    login_as("u-vip-fail")
    txn_cancel = client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")}).json()
    cancel_params = _build_momo_payload(
        txn_cancel["ma_giao_dich"],
        txn_cancel["so_tien"],
        result_code=1006,
        trans_id="0",
    )
    r_cancel = client.get(MOMO_CALLBACK, params=cancel_params, follow_redirects=False)
    assert r_cancel.status_code == 302
    assert "vipPayment=cancelled" in r_cancel.headers["location"]

    txn_fail = client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")}).json()
    fail_payload = _build_momo_payload(
        txn_fail["ma_giao_dich"],
        txn_fail["so_tien"],
        result_code=1005,
        trans_id="FAIL_01",
    )
    r_fail = client.post(MOMO_IPN, json=fail_payload)
    assert r_fail.status_code == 200
    assert r_fail.json()["code"] == "PAYMENT_FAILED"

    txns = {t["ma_giao_dich"]: t for t in client.get(TXNS).json()}
    assert txns[txn_cancel["ma_giao_dich"]]["trang_thai"] == "CANCELLED"
    assert txns[txn_fail["ma_giao_dich"]]["trang_thai"] == "FAILED"
    assert client.get(MEMBERSHIP).json()["ma_hang"] == "STANDARD"


def test_cannot_buy_lower_tier_while_higher_active(client, login_as):
    login_as("u-vip-lower")
    _buy_and_pay_momo(client, "GOLD")
    r = client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")})
    assert r.status_code == 409


def test_upgrade_to_higher_tier(client, login_as):
    login_as("u-vip-up")
    _buy_and_pay_momo(client, "SILVER")
    assert client.get(MEMBERSHIP).json()["ma_hang"] == "SILVER"
    _buy_and_pay_momo(client, "GOLD")
    assert client.get(MEMBERSHIP).json()["ma_hang"] == "GOLD"


def test_same_tier_extends_expiry(client, login_as):
    login_as("u-vip-extend")
    _buy_and_pay_momo(client, "SILVER")
    first = datetime.fromisoformat(client.get(MEMBERSHIP).json()["ngay_het_han"])
    _buy_and_pay_momo(client, "SILVER")
    second = datetime.fromisoformat(client.get(MEMBERSHIP).json()["ngay_het_han"])
    assert (second - first).days >= 29


def test_expired_membership_falls_back_to_standard(client, login_as):
    login_as("u-vip-expired")
    _buy_and_pay_momo(client, "GOLD")
    _expire_membership("u-vip-expired")

    m = client.get(MEMBERSHIP).json()
    assert m["ma_hang"] == "STANDARD"
    assert m["phan_tram_giam"] == 0
    assert m["con_han"] is False


def test_unknown_package_returns_404(client, login_as):
    login_as("u-vip-404")
    assert client.post(PURCHASE, json={"goi_id": 99999}).status_code == 404


def test_cannot_pay_another_users_transaction(client, login_as):
    login_as("u-vip-owner")
    txn = client.post(PURCHASE, json={"goi_id": _package_id(client, "GOLD")}).json()

    login_as("u-vip-thief")
    r = client.post(f"{TXNS}/{txn['ma_giao_dich']}/momo")
    assert r.status_code == 404


def test_transactions_only_list_own(client, login_as):
    login_as("u-vip-hist-a")
    client.post(PURCHASE, json={"goi_id": _package_id(client, "SILVER")})
    login_as("u-vip-hist-b")
    assert client.get(TXNS).json() == []


def test_vip_benefits_contract_for_checkout(client, login_as):
    """Service 4 (Laravel) đọc discount_percent ở cấp cao nhất của JSON."""
    login_as("u-vip-benefit")
    _buy_and_pay_momo(client, "GOLD")

    r = client.get("/api/users/1/vip-benefits")
    assert r.status_code == 200
    body = r.json()
    assert body["discount_percent"] == 10
    assert body["free_shipping"] is True
    assert body["tier"] == "GOLD"
    assert body["user_id"] == "u-vip-benefit"
