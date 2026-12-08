import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    createVipMomoPayment,
    getMembership,
    listPackages,
    listTransactions,
    purchasePackage,
} from "../../services/loyaltyService";

const STATUS_LABEL = {
    PENDING: "Chờ thanh toán",
    SUCCESS: "Thành công",
    FAILED: "Thất bại",
    CANCELLED: "Đã hủy",
};

const STATUS_BADGE = {
    PENDING: "bg-amber-100 text-amber-700",
    SUCCESS: "bg-emerald-100 text-emerald-700",
    FAILED: "bg-red-100 text-red-600",
    CANCELLED: "bg-gray-100 text-gray-600",
};

const PAYMENT_METHOD_LABEL = {
    MOMO: "Ví điện tử MoMo (MoMo TestPay)",
};

// Service trả giờ UTC không kèm múi giờ, thêm "Z" để trình duyệt đổi đúng giờ địa phương
const toDate = (iso) =>
    iso ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`) : null;
const fmtDate = (iso) => (iso ? toDate(iso).toLocaleDateString("vi-VN") : "");
const fmtMoney = (n) => `${Number(n).toLocaleString("vi-VN")}đ`;

function VipPanel({ onChanged }) {
    const navigate = useNavigate();
    const [membership, setMembership] = useState(null);
    const [packages, setPackages] = useState([]);
    const [selectedPkgId, setSelectedPkgId] = useState(null);
    const [paymentMethod, setPaymentMethod] = useState("MOMO");
    const [txns, setTxns] = useState([]);
    const [message, setMessage] = useState("");
    const [banner, setBanner] = useState(null);
    const [busyKey, setBusyKey] = useState(null);

    const handleError = (err) => {
        console.error("VIP error:", err);
        if (err.response?.status === 401) {
            navigate("/login");
            return;
        }
        setMessage(err.response?.data?.error?.message || "Không kết nối được máy chủ");
    };

    const load = () =>
        Promise.all([getMembership(), listPackages(), listTransactions()])
            .then(([m, p, t]) => {
                setMembership(m);
                setPackages(p);
                setTxns(t);
                setSelectedPkgId((prev) => {
                    if (prev && p.some((pkg) => pkg.id === prev)) return prev;
                    return p[0]?.id ?? null;
                });
            })
            .catch(handleError);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const vipPayment = params.get("vipPayment");
        const txnCode = params.get("txn");
        const code = params.get("code");

        if (vipPayment) {
            if (vipPayment === "success") {
                setBanner({
                    tone: "success",
                    text: txnCode
                        ? `Thanh toán MoMo thành công (${txnCode}). Quyền lợi VIP đã được kích hoạt!`
                        : "Thanh toán MoMo thành công. Quyền lợi VIP đã được kích hoạt!",
                });
            } else if (vipPayment === "cancelled") {
                setBanner({
                    tone: "warning",
                    text: txnCode
                        ? `Bạn đã hủy thanh toán MoMo cho giao dịch ${txnCode}.`
                        : "Bạn đã hủy thanh toán MoMo.",
                });
            } else {
                setBanner({
                    tone: "error",
                    text: `Thanh toán MoMo chưa thành công${code ? ` (${code})` : ""}. Vui lòng thử lại.`,
                });
            }
            window.history.replaceState({}, document.title, window.location.pathname);
        }

        load().then(() => {
            if (vipPayment === "success" && onChanged) {
                onChanged();
            }
        });
    }, []);

    const selectedPkg = packages.find((p) => p.id === selectedPkgId) || packages[0] || null;

    const redirectToMomo = async (maGiaoDich) => {
        const momoRes = await createVipMomoPayment(maGiaoDich);
        if (momoRes?.payUrl) {
            window.location.href = momoRes.payUrl;
            return;
        }
        throw new Error("Không nhận được đường dẫn thanh toán MoMo");
    };

    const handleBuyVip = async () => {
        if (!selectedPkg || busyKey !== null) return;
        setMessage("");
        setBanner(null);
        setBusyKey("buy");
        try {
            const txn = await purchasePackage(selectedPkg.id, paymentMethod);
            await redirectToMomo(txn.ma_giao_dich);
        } catch (err) {
            handleError(err);
            await load();
            setBusyKey(null);
        }
    };

    const handleResumeMomo = async (maGiaoDich) => {
        if (busyKey !== null) return;
        setMessage("");
        setBanner(null);
        setBusyKey(maGiaoDich);
        try {
            await redirectToMomo(maGiaoDich);
        } catch (err) {
            handleError(err);
            await load();
            setBusyKey(null);
        }
    };

    return (
        <div className="mt-4 p-5 sm:px-8 bg-white rounded-xl shadow-2xs">
            <p className="font-bold">Gói VIP</p>

            {membership && (
                <p className="mt-2 text-sm text-gray-600 leading-relaxed">
                    Hạng hiện tại: <b>{membership.ten_hang}</b>
                    {membership.phan_tram_giam > 0 && ` · giảm ${membership.phan_tram_giam}%`}
                    {membership.mien_phi_van_chuyen && " · miễn phí vận chuyển"}
                    {membership.ma_hang !== "STANDARD" && membership.ngay_het_han &&
                        ` · hết hạn ${fmtDate(membership.ngay_het_han)}`}
                    {" · "}{membership.tong_diem} điểm
                </p>
            )}

            {banner && (
                <div
                    role="alert"
                    className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
                        banner.tone === "success"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : banner.tone === "warning"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-red-200 bg-red-50 text-red-600"
                    }`}
                >
                    {banner.text}
                </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3">
                {packages.map((p) => {
                    const isSelected = selectedPkg?.id === p.id;
                    return (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                                setSelectedPkgId(p.id);
                                setMessage("");
                            }}
                            className={`text-left p-4 border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition cursor-pointer ${
                                isSelected
                                    ? "border-orange-400 bg-orange-50/40 ring-1 ring-orange-400"
                                    : "border-gray-200 hover:border-gray-300 bg-white"
                            }`}
                        >
                            <div>
                                <p className="font-bold text-gray-900">{p.ten_goi}</p>
                                <p className="text-sm text-gray-500">
                                    Hạng {p.ma_hang} · {p.so_ngay} ngày
                                </p>
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-3">
                                <p className="font-bold text-orange-500">{fmtMoney(p.gia)}</p>
                                <span
                                    className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                                        isSelected
                                            ? "bg-orange-400 text-white"
                                            : "bg-gray-100 text-gray-600"
                                    }`}
                                >
                                    {isSelected ? "Đã chọn" : "Chọn gói"}
                                </span>
                            </div>
                        </button>
                    );
                })}
            </div>

            {selectedPkg && (
                <div className="mt-5 pt-4 border-t border-gray-100">
                    <p className="font-bold text-sm text-gray-900">Phương thức thanh toán</p>
                    <label
                        htmlFor="vip-pay-momo"
                        className="mt-2.5 flex items-start gap-3 p-3.5 rounded-xl border border-pink-300 bg-pink-50/40 cursor-pointer"
                    >
                        <input
                            type="radio"
                            id="vip-pay-momo"
                            name="vip_payment_method"
                            value="MOMO"
                            checked={paymentMethod === "MOMO"}
                            onChange={() => setPaymentMethod("MOMO")}
                            className="mt-1 accent-pink-600"
                        />
                        <div className="min-w-0">
                            <p className="font-bold text-sm text-gray-900">
                                Ví điện tử MoMo (MoMo TestPay)
                            </p>
                            <p className="text-xs text-gray-500 mt-0.5">
                                Chỉ hỗ trợ thanh toán gói VIP qua cổng MoMo TestPay.
                            </p>
                        </div>
                    </label>

                    <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 rounded-xl p-4">
                        <div>
                            <p className="text-xs text-gray-500">Gói đã chọn: <b>{selectedPkg.ten_goi}</b></p>
                            <p className="text-base font-bold text-orange-500 mt-0.5">
                                Tổng thanh toán: {fmtMoney(selectedPkg.gia)}
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={handleBuyVip}
                            className="w-full sm:w-auto bg-pink-600 hover:bg-pink-700 rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 cursor-pointer transition"
                        >
                            {busyKey === "buy" ? "Đang chuyển sang MoMo..." : "Thanh toán qua MoMo"}
                        </button>
                    </div>
                </div>
            )}

            {message && <p className="mt-4 text-sm text-red-600">{message}</p>}

            {txns.length > 0 && (
                <div className="mt-6">
                    <p className="font-bold mb-2">Lịch sử giao dịch</p>
                    <div className="divide-y divide-gray-100">
                        {txns.map((t) => (
                            <div
                                key={t.ma_giao_dich}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs sm:text-sm text-gray-600"
                            >
                                <div className="min-w-0">
                                    <p className="break-all font-medium text-gray-800">
                                        {fmtDate(t.ngay_tao)} · {t.ma_giao_dich}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        {PAYMENT_METHOD_LABEL[t.phuong_thuc_thanh_toan] || t.phuong_thuc_thanh_toan}
                                    </p>
                                </div>
                                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                                    <span className="font-semibold text-gray-800">
                                        {fmtMoney(t.so_tien)}
                                    </span>
                                    <span
                                        className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                                            STATUS_BADGE[t.trang_thai] || "bg-gray-100 text-gray-600"
                                        }`}
                                    >
                                        {STATUS_LABEL[t.trang_thai] || t.trang_thai}
                                    </span>
                                    {t.trang_thai === "PENDING" && (
                                        <button
                                            type="button"
                                            disabled={busyKey !== null}
                                            onClick={() => handleResumeMomo(t.ma_giao_dich)}
                                            className="px-3 py-1 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                                        >
                                            {busyKey === t.ma_giao_dich ? "Đang mở..." : "Thanh toán MoMo"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

export default VipPanel;
