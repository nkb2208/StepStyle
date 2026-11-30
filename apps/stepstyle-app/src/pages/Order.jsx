import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "../layouts/Footer";
import NavBar from "../layouts/NavBar";
import {
    getMyOrders,
    cancelOrder,
    confirmOrderReceived,
    createMomoPayment,
    createVnpayPayment,
} from "../services/orderApiService";
import { FALLBACK_PRODUCT_IMAGE } from "../services/storefrontProductService";
import { isCustomerLoggedIn, showToast } from "../utils/cartHelper";
import {
    REQUEST_STATUSES,
    REQUEST_TYPES,
    listAfterSalesRequests,
    listReviews,
    saveAfterSalesContext,
} from "../services/afterSalesService";

const STATUS_TABS = [
    { key: "ALL", label: "Tất cả" },
    { key: "PENDING", label: "Chờ xác nhận" },
    { key: "PROCESSING", label: "Đang xử lý" },
    { key: "SHIPPED", label: "Đang giao hàng" },
    { key: "DELIVERED", label: "Giao thành công" },
    { key: "CANCELLED", label: "Đã hủy" },
];

const getPaymentName = (methodId) => {
    if (methodId === 1) return "Thanh toán khi nhận hàng (COD)";
    if (methodId === 2) return "Chuyển khoản ngân hàng (VietQR)";
    if (methodId === 3) return "Ví điện tử MoMo";
    if (methodId === 4 || methodId === 5) return "VNPay QR / Thẻ ATM";
    return "Chưa xác định";
};

const getOrderShippingPartner = (order) => {
    if (order?.don_vi_van_chuyen) return order.don_vi_van_chuyen;
    const match = String(order?.ghi_chu || "").match(/^\[Vận chuyển:\s*([^\]]+)\]/);
    return match ? match[1].trim() : null;
};

const getOrderStatusText = (status) => {
    const statusMap = {
        PENDING: "Chờ xác nhận",
        PROCESSING: "Đang xử lý",
        SHIPPED: "Đang giao hàng",
        DELIVERED: "Giao thành công",
        CANCELLED: "Đã hủy",
    };
    return statusMap[status] || status;
};

const getOrderStatusColor = (status) => {
    switch (status) {
        case "PENDING":
            return "bg-yellow-100 text-yellow-700";
        case "PROCESSING":
            return "bg-blue-100 text-blue-600";
        case "SHIPPED":
            return "bg-purple-100 text-purple-600";
        case "DELIVERED":
            return "bg-emerald-100 text-emerald-700";
        case "CANCELLED":
            return "bg-red-100 text-red-500";
        default:
            return "bg-gray-100 text-gray-600";
    }
};

function Order() {
    const navigate = useNavigate();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("ALL");
    const [openOrderId, setOpenOrderId] = useState(null);
    const [busyOrderId, setBusyOrderId] = useState(null);
    const [confirmModalOrder, setConfirmModalOrder] = useState(null);
    const [cancelModal, setCancelModal] = useState(null);
    const cancelLockRef = useRef(false);
    const cancelPrimaryBtnRef = useRef(null);
    const [customerUserId, setCustomerUserId] = useState(null);
    const [userReviews, setUserReviews] = useState([]);
    const [userRequests, setUserRequests] = useState([]);

    const loadOrders = async () => {
        if (!isCustomerLoggedIn()) {
            setOrders([]);
            setLoading(false);
            navigate("/login");
            return;
        }
        try {
            setLoading(true);
            const data = await getMyOrders();
            const list = Array.isArray(data?.data) ? data.data : [];
            setOrders(list);

            const uid = list[0]?.ma_nguoi_dung ? Number(list[0].ma_nguoi_dung) : null;
            if (uid) {
                setCustomerUserId(uid);
                saveAfterSalesContext({ userId: uid, orders: list });
                const [revs, reqs] = await Promise.all([
                    listReviews({ ma_nguoi_dung: uid }).catch(() => []),
                    listAfterSalesRequests({ ma_nguoi_dung: uid }).catch(() => []),
                ]);
                setUserReviews(revs);
                setUserRequests(reqs);
            } else {
                setUserReviews([]);
                setUserRequests([]);
            }
        } catch (error) {
            console.error("Lỗi tải đơn hàng:", error);
            if (error?.response?.status === 401) {
                navigate("/login");
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (
            params.has("gateway") ||
            params.has("paymentStatus") ||
            params.has("resultCode") ||
            params.has("vnp_ResponseCode")
        ) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
        loadOrders();
    }, []);

    const filteredOrders = useMemo(() => {
        if (activeTab === "ALL") return orders;
        return orders.filter((o) => o.trang_thai_don_hang === activeTab);
    }, [orders, activeTab]);

    const statusCounts = useMemo(() => {
        const counts = { ALL: orders.length };
        for (const o of orders) {
            counts[o.trang_thai_don_hang] = (counts[o.trang_thai_don_hang] || 0) + 1;
        }
        return counts;
    }, [orders]);

    const handleToggleOrder = (orderId) => {
        setOpenOrderId((prev) => (prev === orderId ? null : orderId));
    };

    const handlePayMomo = async (orderId) => {
        try {
            const res = await createMomoPayment(orderId);
            if (res?.payUrl) {
                window.location.href = res.payUrl;
            } else {
                showToast("Không tạo được link thanh toán MoMo", "error");
            }
        } catch (error) {
            console.error("Lỗi kết nối MoMo:", error);
            showToast("Lỗi khi kết nối tới cổng thanh toán MoMo", "error");
        }
    };

    const handlePayVnpay = async (orderId) => {
        try {
            const res = await createVnpayPayment(orderId);
            if (res?.payUrl) {
                window.location.href = res.payUrl;
            } else {
                showToast("Không tạo được link thanh toán VNPAY", "error");
            }
        } catch (error) {
            console.error("Lỗi kết nối VNPAY:", error);
            showToast("Lỗi khi kết nối tới cổng thanh toán VNPAY", "error");
        }
    };

    useEffect(() => {
        if (!cancelModal) return;

        const handleKeyDown = (e) => {
            if (e.key === "Escape" && cancelModal.step !== "loading") {
                setCancelModal(null);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        if (cancelPrimaryBtnRef.current) {
            cancelPrimaryBtnRef.current.focus();
        }

        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [cancelModal?.step, Boolean(cancelModal)]);

    const handleOpenCancelModal = (order) => {
        if (cancelLockRef.current) return;
        setCancelModal({
            order,
            step: "confirm",
            errorMessage: "",
            canRetry: true,
        });
    };

    const handleCloseCancelModal = () => {
        if (cancelModal?.step === "loading" || cancelLockRef.current) {
            return;
        }
        setCancelModal(null);
    };

    const handleConfirmCancelOrder = async () => {
        if (!cancelModal?.order || cancelLockRef.current) return;

        const targetOrder = cancelModal.order;
        const orderId = targetOrder.ma_don_hang;

        cancelLockRef.current = true;
        setBusyOrderId(orderId);
        setCancelModal({
            order: targetOrder,
            step: "loading",
            errorMessage: "",
            canRetry: false,
        });

        try {
            const res = await cancelOrder(orderId);
            const updatedOrder = res?.data;

            setOrders((prev) =>
                prev.map((o) =>
                    o.ma_don_hang === orderId
                        ? {
                              ...o,
                              ...(updatedOrder || {}),
                              trang_thai_don_hang: "CANCELLED",
                          }
                        : o
                )
            );

            setCancelModal({
                order: targetOrder,
                step: "success",
                errorMessage: "",
                canRetry: false,
            });

            loadOrders();
        } catch (error) {
            console.error("Lỗi hủy đơn:", error);
            const status = error?.response?.status;
            const message =
                error?.response?.data?.message ||
                "Không thể hủy đơn hàng. Vui lòng thử lại sau.";

            if (status === 409) {
                loadOrders();
            }

            setCancelModal({
                order: targetOrder,
                step: "error",
                errorMessage: message,
                canRetry: status !== 409 && status !== 404,
            });
        } finally {
            cancelLockRef.current = false;
            setBusyOrderId(null);
        }
    };

    const handleConfirmReceived = async (order) => {
        const orderId = order.ma_don_hang;
        try {
            setBusyOrderId(orderId);
            await confirmOrderReceived(orderId);
            setConfirmModalOrder(null);
            showToast("Xác nhận đã nhận hàng! Đơn đã chuyển sang Giao thành công.");
            await loadOrders();
            setOpenOrderId(orderId);
        } catch (error) {
            console.error("Lỗi xác nhận nhận hàng:", error);
            showToast(
                error?.response?.data?.message || "Không thể xác nhận đã nhận hàng",
                "error"
            );
        } finally {
            setBusyOrderId(null);
        }
    };

    const handleGoToRating = (order, item = null) => {
        const targetItem = item || order.items?.[0] || null;
        const productId = targetItem?.ma_san_pham || "";
        const uid = order.ma_nguoi_dung || customerUserId || null;
        const query = new URLSearchParams({
            orderId: String(order.ma_don_hang),
            ...(productId ? { productId: String(productId) } : {}),
        }).toString();

        navigate(`/rating?${query}`, {
            state: {
                order,
                item: targetItem,
                productId: productId ? Number(productId) : null,
                userId: uid ? Number(uid) : null,
            },
        });
    };

    const handleGoToAfterSales = (order = null, item = null, initialType = null) => {
        const uid = order?.ma_nguoi_dung || customerUserId || null;
        const type =
            initialType ||
            (order?.trang_thai_don_hang === "DELIVERED" ? "EXCHANGE" : "SUPPORT");
        const params = new URLSearchParams();
        if (order?.ma_don_hang) params.set("orderId", String(order.ma_don_hang));
        if (item?.ma_bien_the) params.set("variantId", String(item.ma_bien_the));
        if (type) params.set("type", type);
        const qs = params.toString();

        navigate(qs ? `/after-sales?${qs}` : "/after-sales", {
            state: {
                order: order || undefined,
                orders,
                item: item || undefined,
                userId: uid ? Number(uid) : null,
                initialType: type,
            },
        });
    };

    const findReviewForOrderProduct = (orderId, productId) =>
        userReviews.find(
            (r) =>
                Number(r.ma_don_hang) === Number(orderId) &&
                Number(r.ma_san_pham) === Number(productId)
        ) || null;

    const getOrderRequests = (orderId) =>
        userRequests.filter((r) => Number(r.ma_don_hang) === Number(orderId));

    return (
        <div className="min-h-screen flex flex-col bg-gray-100">
            <NavBar />

            <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-2xl sm:text-3xl font-bold text-gray-900">Đơn hàng của tôi</p>
                    <button
                        type="button"
                        onClick={() => handleGoToAfterSales(null, null, "EXCHANGE")}
                        className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-orange-200 text-orange-600 hover:bg-orange-50 text-xs sm:text-sm font-bold shadow-2xs transition w-fit"
                    >
                        <span>Hậu mãi & Đổi trả</span>
                        {userRequests.length > 0 && (
                            <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-orange-500 text-white">
                                {userRequests.length}
                            </span>
                        )}
                    </button>
                </div>

                <div className="mt-4 bg-white rounded-xl shadow-2xs overflow-x-auto">
                    <div className="flex min-w-max border-b border-gray-100">
                        {STATUS_TABS.map((tab) => {
                            const active = activeTab === tab.key;
                            const count = statusCounts[tab.key] || 0;
                            return (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => setActiveTab(tab.key)}
                                    className={`px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                                        active
                                            ? "border-orange-500 text-orange-500 bg-orange-50/40"
                                            : "border-transparent text-gray-600 hover:text-orange-500"
                                    }`}
                                >
                                    {tab.label}
                                    {count > 0 && (
                                        <span
                                            className={`ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full ${
                                                active
                                                    ? "bg-orange-500 text-white"
                                                    : "bg-gray-100 text-gray-500"
                                            }`}
                                        >
                                            {count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Order List */}
                <div className="mt-4 space-y-4">
                    {loading ? (
                        <p className="bg-white rounded-xl p-6 text-gray-500">Đang tải đơn hàng...</p>
                    ) : filteredOrders.length === 0 ? (
                        <div className="bg-white rounded-xl p-8 text-center text-gray-500">
                            <p>Chưa có đơn hàng nào ở trạng thái này.</p>
                        </div>
                    ) : (
                        filteredOrders.map((order) => {
                            const isOpen = openOrderId === order.ma_don_hang;
                            const isBusy = busyOrderId === order.ma_don_hang;
                            const isShipped = order.trang_thai_don_hang === "SHIPPED";
                            const isDelivered = order.trang_thai_don_hang === "DELIVERED";
                            const orderReqs = getOrderRequests(order.ma_don_hang);
                            const latestReq = orderReqs[0] || null;

                            return (
                                <div
                                    key={order.ma_don_hang}
                                    className="bg-white rounded-xl shadow-2xs overflow-hidden border border-gray-100"
                                >
                                    {/* Order Header */}
                                    <button
                                        type="button"
                                        onClick={() => handleToggleOrder(order.ma_don_hang)}
                                        className="w-full flex items-center justify-between gap-3 p-4 sm:px-5 text-left cursor-pointer hover:bg-gray-50/70 transition"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                                                <p className="text-sm sm:text-base font-bold text-gray-900">
                                                    ORDER-{order.ma_don_hang}
                                                </p>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-xl text-xs font-bold ${getOrderStatusColor(
                                                        order.trang_thai_don_hang
                                                    )}`}
                                                >
                                                    {getOrderStatusText(order.trang_thai_don_hang)}
                                                </span>
                                                {latestReq && (
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded-xl text-[11px] font-bold ${
                                                            REQUEST_STATUSES[latestReq.trang_thai]?.badge ||
                                                            "bg-indigo-100 text-indigo-700"
                                                        }`}
                                                    >
                                                        {REQUEST_TYPES[latestReq.loai_yeu_cau]?.shortLabel || latestReq.loai_yeu_cau}:{" "}
                                                        {REQUEST_STATUSES[latestReq.trang_thai]?.label || latestReq.trang_thai}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-500 font-semibold text-xs sm:text-sm">
                                                <p>{new Date(order.ngay_dat).toLocaleDateString("vi-VN")}</p>
                                                <p>{order.items?.length || 0} sản phẩm</p>
                                                <p className="font-bold text-orange-500">
                                                    {Number(order.tong_thanh_toan).toLocaleString("vi-VN")} đ
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0 text-gray-400">
                                            <span className="hidden sm:inline text-xs font-medium">
                                                {isOpen ? "Thu gọn" : "Xem chi tiết"}
                                            </span>
                                            {!isOpen ? (
                                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="6 9 12 15 18 9"></polyline>
                                                </svg>
                                            ) : (
                                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="18 15 12 9 6 15"></polyline>
                                                </svg>
                                            )}
                                        </div>
                                    </button>

                                    {!isOpen && isShipped && (
                                        <div className="px-4 sm:px-5 py-3 bg-orange-50/50 border-t border-orange-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                            <p className="text-xs sm:text-sm text-gray-600">
                                                Đơn hàng đang trên đường giao đến bạn. Khi nhận được hàng, hãy xác nhận bên dưới.
                                            </p>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => setConfirmModalOrder(order)}
                                                className="shrink-0 cursor-pointer px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold rounded-xl transition disabled:opacity-50"
                                            >
                                                Đã nhận được hàng
                                            </button>
                                        </div>
                                    )}

                                    {/* Expanded Order Details */}
                                    {isOpen && (
                                        <div className="w-full p-4 sm:p-5 bg-white flex flex-col gap-3 border-t border-gray-100">
                                            {order.items?.map((item, idx) => (
                                                <div
                                                    key={item.ma_chi_tiet || item.ma_bien_the || idx}
                                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <img
                                                            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0 bg-gray-100"
                                                            src={item.hinh_anh || FALLBACK_PRODUCT_IMAGE}
                                                            alt={item.ten_san_pham}
                                                            onError={(e) => {
                                                                e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                                                            }}
                                                        />
                                                        <div className="min-w-0">
                                                            <p className="font-semibold text-sm sm:text-base text-gray-900 line-clamp-2">
                                                                {item.ten_san_pham}
                                                            </p>
                                                            <p className="text-xs text-gray-500 mt-0.5">
                                                                Size {item.kich_co} • {item.mau_sac} • x{item.so_luong}
                                                            </p>
                                                            <p className="font-bold text-sm text-orange-500 mt-1 sm:hidden">
                                                                {Number(item.don_gia).toLocaleString("vi-VN")} đ
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                                        <p className="hidden sm:block font-bold text-sm sm:text-base text-gray-800">
                                                            {Number(item.don_gia).toLocaleString("vi-VN")} đ
                                                        </p>

                                                        {isDelivered && (() => {
                                                            const reviewed = findReviewForOrderProduct(
                                                                order.ma_don_hang,
                                                                item.ma_san_pham
                                                            );
                                                            return (
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleGoToRating(order, item)}
                                                                        className={`cursor-pointer px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                                                                            reviewed
                                                                                ? "bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                                                                : "bg-orange-500 hover:bg-orange-600 text-white"
                                                                        }`}
                                                                    >
                                                                        {reviewed ? `Đã đánh giá ${reviewed.so_sao}★` : "Đánh giá"}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleGoToAfterSales(order, item, "EXCHANGE")
                                                                        }
                                                                        className="cursor-pointer px-3 py-2 rounded-xl text-xs sm:text-sm font-bold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
                                                                    >
                                                                        Đổi / Trả
                                                                    </button>
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                </div>
                                            ))}

                                            {/* Address, Payment & Grand Total */}
                                            <div className="mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                                                <div className="space-y-1">
                                                    <p className="text-gray-600 break-words">
                                                        <span className="text-gray-400">Giao đến:</span>{" "}
                                                        {order.dia_chi_giao_hang}
                                                    </p>
                                                    <p className="text-gray-600 flex flex-wrap items-center gap-2">
                                                        <span>
                                                            <span className="text-gray-400">Vận chuyển:</span>{" "}
                                                            {getOrderShippingPartner(order) || "Giao hàng tiêu chuẩn"}
                                                        </span>
                                                        <span className="text-xs font-semibold text-gray-500">
                                                            (Phí ship:{" "}
                                                            {Number(order.phi_van_chuyen || 0) === 0
                                                                ? "Miễn phí"
                                                                : `${Number(order.phi_van_chuyen).toLocaleString("vi-VN")} đ`}
                                                            )
                                                        </span>
                                                    </p>
                                                    <p className="text-gray-600 flex flex-wrap items-center gap-2">
                                                        <span>
                                                            <span className="text-gray-400">Thanh toán:</span>{" "}
                                                            {getPaymentName(order.payment?.ma_phuong_thuc)}
                                                        </span>
                                                        <span
                                                            className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                                                                order.payment?.trang_thai_thanh_toan === "SUCCESS"
                                                                    ? "bg-green-100 text-green-600"
                                                                    : "bg-orange-100 text-orange-500"
                                                            }`}
                                                        >
                                                            {order.payment?.trang_thai_thanh_toan === "SUCCESS"
                                                                ? "Đã thanh toán"
                                                                : "Chưa thanh toán"}
                                                        </span>
                                                    </p>
                                                </div>

                                                <div className="sm:text-right shrink-0">
                                                    <p className="text-xs sm:text-sm text-gray-500">Tổng cộng</p>
                                                    <p className="text-lg sm:text-xl font-bold text-orange-500">
                                                        {Number(order.tong_thanh_toan).toLocaleString("vi-VN")}đ
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                {isShipped && (
                                                    <>
                                                        <p className="text-xs text-gray-500">
                                                            Nhấn <b>Đã nhận được hàng</b> sau khi bạn đã kiểm tra sản phẩm.
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleGoToAfterSales(order, null, "SUPPORT")}
                                                                className="flex-1 sm:flex-none cursor-pointer px-4 py-2.5 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold text-xs sm:text-sm rounded-xl transition"
                                                            >
                                                                Yêu cầu hỗ trợ
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => setConfirmModalOrder(order)}
                                                                className="flex-1 sm:flex-none cursor-pointer px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition disabled:opacity-50"
                                                            >
                                                                {isBusy ? "Đang xác nhận..." : "Đã nhận được hàng"}
                                                            </button>
                                                        </div>
                                                    </>
                                                )}

                                                {isDelivered && (
                                                    <>
                                                        <p className="text-xs text-emerald-600 font-medium">
                                                            ✓ Đơn hàng đã giao thành công. Bạn có thể đánh giá sản phẩm hoặc gửi yêu cầu đổi/trả hàng.
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleGoToAfterSales(order, order.items?.[0], "EXCHANGE")}
                                                                className="flex-1 sm:flex-none cursor-pointer px-4 py-2.5 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs sm:text-sm rounded-xl transition"
                                                            >
                                                                Yêu cầu đổi / trả hàng
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleGoToRating(order)}
                                                                className="flex-1 sm:flex-none cursor-pointer px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition"
                                                            >
                                                                Đánh giá
                                                            </button>
                                                        </div>
                                                    </>
                                                )}

                                                {order.trang_thai_don_hang === "PROCESSING" && (
                                                    <>
                                                        <p className="text-xs text-gray-500">
                                                            Đơn hàng đang được chuẩn bị. Cần giải đáp? Hãy gửi yêu cầu hỗ trợ.
                                                        </p>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleGoToAfterSales(order, null, "SUPPORT")}
                                                            className="w-full sm:w-auto cursor-pointer px-4 py-2.5 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold text-xs sm:text-sm rounded-xl transition"
                                                        >
                                                            Yêu cầu hỗ trợ
                                                        </button>
                                                    </>
                                                )}

                                                {order.trang_thai_don_hang === "PENDING" && (
                                                    <div className="w-full flex flex-col gap-2">
                                                        {order.payment?.ma_phuong_thuc === 3 &&
                                                            order.payment?.trang_thai_thanh_toan !== "SUCCESS" && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handlePayMomo(order.ma_don_hang)}
                                                                    className="cursor-pointer w-full font-bold p-3 bg-pink-500 hover:bg-pink-600 text-white text-sm sm:text-base rounded-xl"
                                                                >
                                                                    Thanh toán MoMo ngay
                                                                </button>
                                                            )}

                                                        {(order.payment?.ma_phuong_thuc === 4 || order.payment?.ma_phuong_thuc === 5) &&
                                                            order.payment?.trang_thai_thanh_toan !== "SUCCESS" && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handlePayVnpay(order.ma_don_hang)}
                                                                    className="cursor-pointer w-full font-bold p-3 bg-blue-600 hover:bg-blue-700 text-white text-sm sm:text-base rounded-xl"
                                                                >
                                                                    Thanh toán VNPAY ngay
                                                                </button>
                                                            )}

                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleGoToAfterSales(order, null, "SUPPORT")}
                                                                className="cursor-pointer w-full font-bold p-3 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-sm sm:text-base rounded-xl"
                                                            >
                                                                Yêu cầu hỗ trợ
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => handleOpenCancelModal(order)}
                                                                className="cursor-pointer w-full font-bold p-3 bg-red-400 hover:bg-red-500 text-white text-sm sm:text-base rounded-xl disabled:opacity-50"
                                                            >
                                                                {isBusy ? "Đang hủy..." : "Hủy đơn"}
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {cancelModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="cancel-order-modal-title"
                    className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4 transition-opacity duration-200"
                    onClick={handleCloseCancelModal}
                >
                    <div
                        className="relative bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-gray-100 transform transition-all duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {cancelModal.step !== "loading" && (
                            <button
                                type="button"
                                onClick={handleCloseCancelModal}
                                aria-label="Đóng hộp thoại"
                                className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        )}

                        {cancelModal.step === "confirm" && (
                            <>
                                <div className="flex items-start gap-3.5 pr-6">
                                    <div className="w-11 h-11 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={2}
                                                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                                            />
                                        </svg>
                                    </div>
                                    <div>
                                        <h3 id="cancel-order-modal-title" className="text-lg font-bold text-gray-900">
                                            Xác nhận hủy đơn hàng
                                        </h3>
                                        <p className="mt-1 text-sm text-gray-600 leading-relaxed">
                                            Bạn có chắc chắn muốn hủy đơn hàng này không? Thao tác này không thể hoàn tác.
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-4 rounded-xl bg-gray-50 border border-gray-200/80 p-3.5 text-sm space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-gray-500">Mã đơn hàng</span>
                                        <span className="font-bold text-gray-900">
                                            ORDER-{cancelModal.order.ma_don_hang}
                                        </span>
                                    </div>
                                    {cancelModal.order.tong_thanh_toan !== undefined &&
                                        cancelModal.order.tong_thanh_toan !== null && (
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-gray-500">Tổng giá trị</span>
                                                <span className="font-bold text-orange-500">
                                                    {Number(cancelModal.order.tong_thanh_toan).toLocaleString("vi-VN")} đ
                                                </span>
                                            </div>
                                        )}
                                </div>

                                <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                                    <button
                                        ref={cancelPrimaryBtnRef}
                                        type="button"
                                        onClick={handleCloseCancelModal}
                                        className="px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                                    >
                                        Quay lại
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleConfirmCancelOrder}
                                        className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition cursor-pointer"
                                    >
                                        Xác nhận hủy
                                    </button>
                                </div>
                            </>
                        )}

                        {cancelModal.step === "loading" && (
                            <div className="py-6 flex flex-col items-center text-center">
                                <span
                                    className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-orange-500 border-t-transparent"
                                    aria-hidden="true"
                                />
                                <h3 id="cancel-order-modal-title" className="mt-4 text-base font-bold text-gray-900">
                                    Đang hủy đơn hàng...
                                </h3>
                                <p className="mt-1 text-xs sm:text-sm text-gray-500">
                                    Vui lòng đợi trong giây lát, không đóng cửa sổ này.
                                </p>
                            </div>
                        )}

                        {cancelModal.step === "success" && (
                            <div className="py-2 flex flex-col items-center text-center">
                                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                                    <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                                    </svg>
                                </div>
                                <h3 id="cancel-order-modal-title" className="mt-3.5 text-lg font-bold text-gray-900">
                                    Hủy đơn hàng thành công
                                </h3>
                                <p className="mt-1.5 text-sm text-gray-600">
                                    Đơn hàng của bạn đã được hủy thành công.
                                </p>
                                <p className="mt-1 text-xs font-semibold text-gray-400">
                                    ORDER-{cancelModal.order.ma_don_hang}
                                </p>
                                <button
                                    ref={cancelPrimaryBtnRef}
                                    type="button"
                                    onClick={handleCloseCancelModal}
                                    className="mt-6 w-full sm:w-auto px-8 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition cursor-pointer"
                                >
                                    Đóng
                                </button>
                            </div>
                        )}

                        {cancelModal.step === "error" && (
                            <div className="py-2 flex flex-col items-center text-center">
                                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                                    <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </div>
                                <h3 id="cancel-order-modal-title" className="mt-3.5 text-lg font-bold text-gray-900">
                                    Không thể hủy đơn hàng
                                </h3>
                                <p className="mt-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 w-full">
                                    {cancelModal.errorMessage}
                                </p>
                                <div className="mt-6 flex flex-col-reverse sm:flex-row justify-center gap-2.5 w-full">
                                    <button
                                        ref={cancelPrimaryBtnRef}
                                        type="button"
                                        onClick={handleCloseCancelModal}
                                        className="px-5 py-2.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                                    >
                                        Đóng
                                    </button>
                                    {cancelModal.canRetry && (
                                        <button
                                            type="button"
                                            onClick={handleConfirmCancelOrder}
                                            className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition cursor-pointer"
                                        >
                                            Thử lại
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {confirmModalOrder && (
                <div
                    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
                    onClick={() => setConfirmModalOrder(null)}
                >
                    <div
                        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-full bg-orange-100 text-orange-500 flex items-center justify-center shrink-0">
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-gray-900">Xác nhận đã nhận hàng</h3>
                                <p className="text-xs text-gray-500">
                                    Đơn hàng ORDER-{confirmModalOrder.ma_don_hang}
                                </p>
                            </div>
                        </div>

                        <p className="mt-4 text-sm text-gray-600 leading-relaxed">
                            Bạn xác nhận đã nhận được đầy đủ sản phẩm nguyên vẹn? Sau khi xác nhận, đơn hàng sẽ chuyển sang trạng thái{" "}
                            <span className="font-bold text-emerald-600">Giao thành công</span> và bạn có thể đánh giá sản phẩm ngay.
                        </p>

                        <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setConfirmModalOrder(null)}
                                className="px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                            >
                                Chưa nhận được
                            </button>
                            <button
                                type="button"
                                disabled={busyOrderId === confirmModalOrder.ma_don_hang}
                                onClick={() => handleConfirmReceived(confirmModalOrder)}
                                className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                            >
                                {busyOrderId === confirmModalOrder.ma_don_hang
                                    ? "Đang xử lý..."
                                    : "Xác nhận đã nhận hàng"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="mt-auto">
                <Footer />
            </div>
        </div>
    );
}

export default Order;
