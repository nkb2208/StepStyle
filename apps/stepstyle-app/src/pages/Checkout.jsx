import Footer from "../layouts/Footer";
import NavBar from "../layouts/NavBar";
import { Link, Route, Routes, useNavigate } from "react-router-dom";
import { useState, useEffect, useMemo, useRef } from "react";
import { checkout, createMomoPayment, createVnpayPayment, generateIdempotencyKey } from "../services/orderApiService";
import { getPublicSettings } from "../services/storefrontSettingsService";
import { getProfile as getLoyaltyProfile, listAddresses } from "../services/loyaltyService";
import { clearGuestCart, isCustomerLoggedIn, loadActiveCart } from "../utils/cartHelper";

const DEFAULT_PAYMENT_OPTIONS = [
    { code: 'cod', name: 'Thanh toán khi nhận hàng (COD)', description: null },
    { code: 'card', name: 'Thẻ Tín dụng/Ghi nợ', description: null },
    { code: 'momo', name: 'Thanh toán qua Momo', description: null },
    { code: 'vnpay', name: 'Thanh toán qua VNPAY', description: null },
];

const PAYMENT_METHOD_IDS = {
    cod: 1,
    card: 2,
    creditcard: 2,
    momo: 3,
    bank_transfer: 4,
    bank: 4,
    vnpay: 5,
    zalopay: 6,
};

const getMeta = (ma_bien_the) => {
    let metadata = {};
    try {
        const stored = localStorage.getItem('variant_metadata');
        if (stored) metadata = JSON.parse(stored);
    } catch (e) {}
    return {
        ten_san_pham: 'Sản phẩm ' + ma_bien_the,
        thuong_hieu: 'StepStyle',
        don_gia: 2890000,
        kich_co: '38',
        mau_sac: 'Trắng',
        hinh_anh: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&fit=crop&auto=format',
        ...(metadata[ma_bien_the] || {})
    };
};

function CustomerInfo({ info, setInfo }) {
    const navigate = useNavigate();
    const [errors, setErrors] = useState({});

    const handleChange = (field, value) => {
        setInfo({ ...info, [field]: value });
        if (errors[field]) {
            setErrors(prev => ({ ...prev, [field]: null }));
        }
    };

    const handleNext = (e) => {
        e.preventDefault();
        const newErrors = {};

        if (!info.ten_nguoi_nhan || !info.ten_nguoi_nhan.trim()) {
            newErrors.ten_nguoi_nhan = "Vui lòng nhập họ và tên";
        }
        if (!info.so_dien_thoai_nhan || !info.so_dien_thoai_nhan.trim()) {
            newErrors.so_dien_thoai_nhan = "Vui lòng nhập số điện thoại";
        }
        if (!info.dia_chi_giao_hang || !info.dia_chi_giao_hang.trim()) {
            newErrors.dia_chi_giao_hang = "Vui lòng nhập địa chỉ giao hàng";
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        setErrors({});
        navigate('/checkout/purchase');
    };

    return(
        <>
            <form onSubmit={handleNext}>
                <p className="font-bold">Thông tin giao hàng</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    <div>
                        <label className={`text-xs ${errors.ten_nguoi_nhan ? 'text-red-500 font-bold' : ''}`} htmlFor="">Họ và tên *</label> <br />
                        <input 
                            value={info.ten_nguoi_nhan} 
                            onChange={e => handleChange('ten_nguoi_nhan', e.target.value)} 
                            className={`mt-1 border rounded-xl w-full p-2.5 text-sm outline-none transition-colors ${errors.ten_nguoi_nhan ? 'border-red-500 bg-red-50 ring-1 ring-red-500' : 'border-gray-300 focus:border-orange-400'}`} 
                            type="text" 
                        />
                        {errors.ten_nguoi_nhan && <p className="text-red-500 text-xs mt-1">{errors.ten_nguoi_nhan}</p>}
                    </div>

                    <div>
                        <label className={`text-xs ${errors.so_dien_thoai_nhan ? 'text-red-500 font-bold' : ''}`} htmlFor="">Số điện thoại *</label> <br />
                        <input 
                            value={info.so_dien_thoai_nhan} 
                            onChange={e => handleChange('so_dien_thoai_nhan', e.target.value)} 
                            className={`mt-1 border rounded-xl w-full p-2.5 text-sm outline-none transition-colors ${errors.so_dien_thoai_nhan ? 'border-red-500 bg-red-50 ring-1 ring-red-500' : 'border-gray-300 focus:border-orange-400'}`} 
                            type="text" 
                        />
                        {errors.so_dien_thoai_nhan && <p className="text-red-500 text-xs mt-1">{errors.so_dien_thoai_nhan}</p>}
                    </div>
                </div>

                <div className="mt-4">
                    <label className="text-xs" htmlFor="">Email</label> <br />
                    <input
                        value={info.email || ''}
                        onChange={e => handleChange('email', e.target.value)}
                        className="mt-1 border border-gray-300 focus:border-orange-400 rounded-xl w-full p-2.5 text-sm outline-none transition-colors"
                        placeholder="email@example.com"
                        type="email"
                    />
                </div>

                <div className="mt-4">
                    <label className={`text-xs ${errors.dia_chi_giao_hang ? 'text-red-500 font-bold' : ''}`} htmlFor="">Địa chỉ *</label> <br />
                    <input 
                        value={info.dia_chi_giao_hang} 
                        onChange={e => handleChange('dia_chi_giao_hang', e.target.value)} 
                        className={`mt-1 border rounded-xl w-full p-2.5 text-sm outline-none transition-colors ${errors.dia_chi_giao_hang ? 'border-red-500 bg-red-50 ring-1 ring-red-500' : 'border-gray-300 focus:border-orange-400'}`} 
                        placeholder="Số nhà, tên đường, phường/xã" 
                        type="text" 
                    />
                    {errors.dia_chi_giao_hang && <p className="text-red-500 text-xs mt-1">{errors.dia_chi_giao_hang}</p>}
                </div>

                <div className="mt-4">
                    <label className="text-xs" htmlFor="">Thành phố</label> <br />
                    <select className="mt-1 border border-gray-300 focus:border-orange-400 rounded-xl w-full p-2.5 text-sm outline-none bg-white" name="" id="">
                        <option value="">TP. Hồ Chí Minh</option>
                    </select>
                </div>

                <div className="mt-4">
                    <label className="text-xs" htmlFor="">Ghi chú(Tùy chọn)</label> <br />
                    <textarea value={info.ghi_chu} onChange={e => setInfo({...info, ghi_chu: e.target.value})} className="mt-1 border border-gray-300 focus:border-orange-400 rounded-xl w-full p-2.5 text-xs sm:text-sm h-20 outline-none" placeholder="Yêu cầu đặc biệt..."></textarea>
                </div>

                <button type="submit" className="mt-4 p-3 bg-orange-400 hover:bg-orange-500 rounded-xl text-white font-bold flex justify-center items-center w-full">Tiếp tục</button>
            </form>
        </>
    );
}

function Purchase({ info, paymentMethod, setPaymentMethod, paymentOptions }) {
    const navigate = useNavigate();
    const handleToGoCheckOut = () =>{
        const token = localStorage.getItem('token');
        const user = localStorage.getItem('user');

        if(!token || !user){
            sessionStorage.setItem(
                'pending_checkout_state',
                JSON.stringify({ info, paymentMethod })
            );
            sessionStorage.setItem('post_login_redirect', '/checkout/confirm');
            alert('Bạn cần đăng nhập trước khi thanh toán');
            navigate("/login");
            return;
        }
        navigate("/checkout/confirm");
    }
    return(
        <>
            <p className="font-bold">Phương thức thanh toán</p>
            <div>
                {paymentOptions.length === 0 && (
                    <p className="mt-4 text-sm text-gray-500">
                        Hiện chưa có phương thức thanh toán nào được bật.
                    </p>
                )}

                {paymentOptions.map(option => (
                    <div key={option.code} className="flex items-center gap-3 mt-4">
                        <input
                            type="radio"
                            name="payment"
                            id={`pay-${option.code}`}
                            checked={paymentMethod === option.code}
                            onChange={() => setPaymentMethod(option.code)}
                        />
                        <label htmlFor={`pay-${option.code}`}>
                            {option.name}
                            {option.description ? (
                                <span className="block text-xs text-gray-500">{option.description}</span>
                            ) : null}
                        </label>
                    </div>
                ))}

                {paymentMethod === 'card' && (
                    <div className="mt-4 pl-4 border-l-2 border-gray-300">
                        <form action="" className="w-full">
                            <input className="border border-gray-300 rounded-xl w-full p-2" placeholder="Số thẻ" type="text" name="" id="" />
                            <input className="border border-gray-300 rounded-xl w-full p-2 mt-4" placeholder="Tên in trên thẻ" type="text" name="" id="" />
                            
                            <div className="mt-4 w-full flex items-center justify-between gap-2">
                                <input className="border border-gray-300 rounded-xl w-1/2 p-2" placeholder="MM/YY" type="text" name="" id="" />
                                <input className="border border-gray-300 rounded-xl w-1/2 p-2" placeholder="CVV" type="text" name="" id="" />
                            </div>
                        </form>
                    </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row mt-5 gap-3">
                    <Link to='/checkout/info' className="w-full sm:w-1/2 flex items-center justify-center p-3 border border-gray-300 rounded-xl font-bold">Quay lại</Link>
                    <button onClick={handleToGoCheckOut} className="cursor-pointer w-full sm:w-1/2 flex items-center justify-center p-3 bg-orange-400 hover:bg-orange-500 rounded-xl text-white font-bold">Tiếp tục</button>
                </div>
            </div>
        </>
    );
}

function Confirmation({ info, paymentMethod, paymentOptions, cartItems, handleCheckout, isSubmitting, checkoutError }) {
    const paymentName = paymentOptions.find(option => option.code === paymentMethod)?.name || '';
    return(
        <>
            <p className="font-bold">Xác nhận đơn hàng</p>
            <div>
                {cartItems.map((item, index) => {
                    const meta = getMeta(item.ma_bien_the);
                    return (
                        <div key={index} className="mt-4 border-b border-gray-200 pb-4 flex items-start sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <img className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0" src={meta.hinh_anh} alt="" />
                                <div className="min-w-0">
                                    <p className="font-bold text-sm sm:text-base line-clamp-2">{meta.ten_san_pham}</p>
                                    <p className="text-xs text-gray-500">Size {meta.kich_co} - <span>{meta.mau_sac}</span> x{item.so_luong}</p>
                                </div>
                            </div>

                            <div className="shrink-0 font-semibold text-sm sm:text-base">
                                {(item.so_luong * item.don_gia).toLocaleString('vi-VN')} đ
                            </div>
                        </div>
                    );
                })}

                <div className="mt-4 border-b border-gray-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm sm:text-base">
                    <p className="text-gray-500">Giao đến</p>
                    <p className="font-bold text-left sm:text-right">{info.ten_nguoi_nhan} - {info.so_dien_thoai_nhan}<br/>{info.dia_chi_giao_hang || "Chưa nhập địa chỉ"}</p>
                </div>

                <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm sm:text-base">
                    <p className="text-gray-500">Thanh toán</p>
                    <p className="font-bold">{paymentName}</p>
                </div>

                {checkoutError && (
                    <div
                        role="alert"
                        className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
                    >
                        {checkoutError}
                    </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row mt-5 gap-3">
                    {isSubmitting ? (
                        <button
                            type="button"
                            disabled
                            className="w-full sm:w-1/2 flex items-center justify-center p-3 border border-gray-200 bg-gray-100 text-gray-400 rounded-xl font-bold cursor-not-allowed"
                        >
                            Quay lại
                        </button>
                    ) : (
                        <Link to='/checkout/purchase' className="w-full sm:w-1/2 flex items-center justify-center p-3 border border-gray-300 rounded-xl font-bold">Quay lại</Link>
                    )}
                    <button
                        type="button"
                        onClick={handleCheckout}
                        disabled={isSubmitting}
                        aria-busy={isSubmitting}
                        className={`w-full sm:w-1/2 flex items-center justify-center gap-2 p-3 rounded-xl text-white font-bold transition ${
                            isSubmitting
                                ? 'bg-orange-300 cursor-not-allowed'
                                : 'bg-orange-400 hover:bg-orange-500 cursor-pointer'
                        }`}
                    >
                        {isSubmitting && (
                            <span
                                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                                aria-hidden="true"
                            />
                        )}
                        <span>{isSubmitting ? 'Đang xử lý đơn hàng...' : 'Đặt hàng'}</span>
                    </button>
                </div>
            </div>
        </>
    );
}

function CheckOut(){
    const [cart, setCart] = useState(null);
    const [info, setInfo] = useState(() => {
        let initial = {
            ten_nguoi_nhan: '',
            so_dien_thoai_nhan: '',
            email: '',
            dia_chi_giao_hang: '',
            ghi_chu: '',
        };

        // Tự động điền sẵn từ thông tin tài khoản đang đăng nhập trong localStorage
        if (isCustomerLoggedIn()) {
            try {
                const storedUser = JSON.parse(localStorage.getItem('user') || 'null');
                if (storedUser) {
                    initial.ten_nguoi_nhan = storedUser.name || storedUser.ho_ten || '';
                    initial.so_dien_thoai_nhan = storedUser.phone || storedUser.so_dien_thoai || '';
                    initial.email = storedUser.email || '';
                    initial.dia_chi_giao_hang = storedUser.address || storedUser.dia_chi || '';
                }
            } catch {}
        }

        // Ưu tiên khôi phục dữ liệu người dùng vừa nhập trước khi chuyển qua đăng nhập
        try {
            const saved = JSON.parse(sessionStorage.getItem('pending_checkout_state') || 'null');
            if (saved?.info) {
                initial = {
                    ...initial,
                    ...Object.fromEntries(
                        Object.entries(saved.info).filter(([, v]) => typeof v === 'string' && v.trim() !== '')
                    ),
                };
            }
        } catch {}

        return initial;
    });
    const [storeSettings, setStoreSettings] = useState(null);
    const [selectedPayment, setSelectedPayment] = useState(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem('pending_checkout_state') || 'null');
            if (saved?.paymentMethod) return saved.paymentMethod;
        } catch {}
        return '';
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [checkoutError, setCheckoutError] = useState('');
    // Khóa đồng bộ bằng ref để chặn spam click xảy ra trước khi React kịp cập nhật state
    const isSubmittingRef = useRef(false);
    // Đánh dấu đơn hàng đã tạo thành công để không mở lại nút đặt hàng trong lúc chuyển trang
    const orderCreatedRef = useRef(false);
    const navigate = useNavigate();

    useEffect(() => {
        const fetchCart = async () => {
            try {
                const data = await loadActiveCart();
                if (data && data.data) setCart(data.data);
                else setCart(null);
            } catch (error) {
                console.error("Không tải được giỏ hàng:", error);
            }
        };
        fetchCart();
    }, []);

    useEffect(() => {
        if (!isCustomerLoggedIn()) return;
        let active = true;

        const fetchLoggedInProfile = async () => {
            const [profileRes, addressesRes] = await Promise.allSettled([
                getLoyaltyProfile(),
                listAddresses(),
            ]);
            if (!active) return;

            const profile = profileRes.status === 'fulfilled' ? profileRes.value : null;
            const addresses =
                addressesRes.status === 'fulfilled' && Array.isArray(addressesRes.value)
                    ? addressesRes.value
                    : [];
            const defaultAddr = addresses.find((a) => a.mac_dinh) || addresses[0] || null;
            const formattedAddr = defaultAddr
                ? [
                      defaultAddr.dia_chi_chi_tiet,
                      defaultAddr.phuong_xa,
                      defaultAddr.quan_huyen,
                      defaultAddr.tinh_thanh,
                  ]
                      .filter(Boolean)
                      .join(', ')
                : '';

            setInfo((prev) => ({
                ...prev,
                ten_nguoi_nhan:
                    prev.ten_nguoi_nhan ||
                    defaultAddr?.ten_nguoi_nhan ||
                    profile?.ho_ten ||
                    '',
                so_dien_thoai_nhan:
                    prev.so_dien_thoai_nhan ||
                    defaultAddr?.so_dien_thoai ||
                    profile?.so_dien_thoai ||
                    '',
                email: prev.email || profile?.email || '',
                dia_chi_giao_hang: prev.dia_chi_giao_hang || formattedAddr || '',
            }));
        };

        fetchLoggedInProfile();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        const fetchSettings = async () => {
            try {
                const settings = await getPublicSettings();
                if (settings) setStoreSettings(settings);
            } catch (error) {
                console.error("Không tải được cấu hình cửa hàng:", error);
            }
        };
        fetchSettings();
    }, []);

    const cartItems = (cart?.items || []).map(item => ({
        ...item,
        don_gia: Number(item.don_gia ?? getMeta(item.ma_bien_the).don_gia ?? 2890000)
    }));
    const totalItems = cartItems.reduce((acc, item) => acc + item.so_luong, 0);
    const totalPrice = cartItems.reduce((acc, item) => acc + (item.so_luong * item.don_gia), 0);

    const paymentOptions = useMemo(
        () => (storeSettings ? (storeSettings.payment_methods ?? []) : DEFAULT_PAYMENT_OPTIONS),
        [storeSettings]
    );
    const paymentMethod = paymentOptions.some(option => option.code === selectedPayment)
        ? selectedPayment
        : (paymentOptions[0]?.code ?? 'cod');

    const shippingFee = useMemo(() => {
        const base = Number(storeSettings?.base_shipping_fee ?? 0);
        const threshold = Number(storeSettings?.free_shipping_threshold ?? 0);
        return totalPrice >= threshold ? 0 : base;
    }, [storeSettings, totalPrice]);
    const orderTotal = totalPrice + shippingFee;

    // Lấy hoặc tạo mới Idempotency-Key gắn với nội dung đặt hàng hiện tại.
    // Giữ nguyên UUID nếu khách hàng retry cùng giao dịch (timeout / mất mạng),
    // chỉ tạo UUID mới khi nội dung đơn thay đổi hoặc bắt đầu giao dịch mới.
    const getOrCreateCheckoutIdempotencyKey = (payload) => {
        const fingerprint = JSON.stringify({
            ten_nguoi_nhan: payload.ten_nguoi_nhan,
            so_dien_thoai_nhan: payload.so_dien_thoai_nhan,
            dia_chi_giao_hang: payload.dia_chi_giao_hang,
            ma_phuong_thuc: payload.ma_phuong_thuc,
            ma_giam_gia: payload.ma_giam_gia,
            ghi_chu: payload.ghi_chu,
            items: payload.items
                .map((it) => ({ ma_bien_the: it.ma_bien_the, so_luong: it.so_luong }))
                .sort((a, b) => a.ma_bien_the - b.ma_bien_the),
        });

        try {
            const saved = JSON.parse(sessionStorage.getItem('checkout_idempotency_state') || 'null');
            if (saved && saved.fingerprint === fingerprint && saved.key) {
                return saved.key;
            }
        } catch {}

        const newKey = generateIdempotencyKey();
        try {
            sessionStorage.setItem(
                'checkout_idempotency_state',
                JSON.stringify({ fingerprint, key: newKey })
            );
        } catch {}
        return newKey;
    };

    const handleCheckout = async () => {
        // Chặn tuyệt đối nhiều click liên tiếp hoặc gọi lại sau khi đơn đã tạo
        if (isSubmittingRef.current || orderCreatedRef.current) {
            return;
        }

        const token = localStorage.getItem('token');
        const user = localStorage.getItem('user');
        if (!token || !user) {
            sessionStorage.setItem(
                'pending_checkout_state',
                JSON.stringify({ info, paymentMethod })
            );
            sessionStorage.setItem('post_login_redirect', '/checkout/confirm');
            setCheckoutError('Bạn cần đăng nhập trước khi thanh toán.');
            navigate('/login');
            return;
        }

        if (cartItems.length === 0) {
            setCheckoutError('Giỏ hàng của bạn đang trống.');
            return;
        }

        isSubmittingRef.current = true;
        setIsSubmitting(true);
        setCheckoutError('');

        try {
            const ma_phuong_thuc = PAYMENT_METHOD_IDS[paymentMethod] ?? 1;

            const items = cartItems.map(i => {
                const meta = getMeta(i.ma_bien_the);
                return {
                    ma_bien_the: i.ma_bien_the,
                    ten_san_pham: meta.ten_san_pham,
                    kich_co: meta.kich_co,
                    mau_sac: meta.mau_sac,
                    so_luong: i.so_luong,
                    don_gia: i.don_gia
                };
            });

            const payload = {
                ten_nguoi_nhan: info.ten_nguoi_nhan || 'Khách hàng',
                so_dien_thoai_nhan: info.so_dien_thoai_nhan || '0123456789',
                dia_chi_giao_hang: info.dia_chi_giao_hang || 'Tại nhà',
                phi_van_chuyen: shippingFee,
                tien_giam_gia: 0,
                ma_giam_gia: null,
                ghi_chu: info.ghi_chu || '',
                ma_phuong_thuc,
                items
            };

            const idempotencyKey = getOrCreateCheckoutIdempotencyKey(payload);
            const res = await checkout(payload, idempotencyKey);
            const createdOrder = res?.data;

            // Đánh dấu đã tạo đơn thành công -> giữ nút bị khóa đến khi rời trang
            orderCreatedRef.current = true;
            sessionStorage.removeItem('pending_checkout_state');
            sessionStorage.removeItem('checkout_idempotency_state');
            clearGuestCart();

            if (paymentMethod === 'momo' && createdOrder?.ma_don_hang) {
                try {
                    const momoRes = await createMomoPayment(createdOrder.ma_don_hang);
                    if (momoRes?.payUrl) {
                        window.location.href = momoRes.payUrl;
                        return;
                    }
                } catch (momoErr) {
                    console.error("Lỗi tạo thanh toán MoMo:", momoErr);
                }
            }

            if (paymentMethod === 'vnpay' && createdOrder?.ma_don_hang) {
                try {
                    const vnpayRes = await createVnpayPayment(createdOrder.ma_don_hang);
                    if (vnpayRes?.payUrl) {
                        window.location.href = vnpayRes.payUrl;
                        return;
                    }
                } catch (vnpayErr) {
                    console.error("Lỗi tạo thanh toán VNPAY:", vnpayErr);
                }
            }

            navigate("/order");
        } catch (error) {
            console.error("Lỗi đặt hàng:", error);
            const serverMsg = error?.response?.data?.message;
            setCheckoutError(serverMsg || 'Đặt hàng thất bại. Vui lòng thử lại.');
        } finally {
            // Chỉ mở khóa lại nút nếu đơn hàng CHƯA được tạo thành công
            if (!orderCreatedRef.current) {
                isSubmittingRef.current = false;
                setIsSubmitting(false);
            }
        }
    };

    return(
        <div className="bg-gray-100 flex flex-col min-h-screen">
            <div>
                <NavBar/>
            </div>

            <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-10 py-6 sm:py-10 flex-1">
                <div>
                    <p className="text-2xl sm:text-3xl font-bold">Thanh toán</p>

                    <div className="flex flex-col lg:flex-row gap-4 sm:gap-6 mt-4 sm:mt-6">
                        <div className="w-full lg:w-2/3 bg-white p-4 sm:p-6 rounded-xl shadow-2xs">
                            <Routes>
                                <Route path="/" element={<CustomerInfo info={info} setInfo={setInfo} />} />
                                <Route path="/info" element={<CustomerInfo info={info} setInfo={setInfo} />} />
                                <Route path="/purchase" element={<Purchase info={info} paymentMethod={paymentMethod} setPaymentMethod={setSelectedPayment} paymentOptions={paymentOptions} />} />
                                <Route path="/confirm" element={<Confirmation info={info} paymentMethod={paymentMethod} paymentOptions={paymentOptions} cartItems={cartItems} handleCheckout={handleCheckout} isSubmitting={isSubmitting} checkoutError={checkoutError} />} />
                            </Routes>
                        </div>

                        <div className="w-full lg:w-1/3 bg-white rounded-xl p-4 sm:p-5 h-fit shadow-2xs">
                            <p className="font-bold">Đơn hàng (<span>{totalItems}</span> sản phẩm)</p>

                            <div className="pb-4 border-b mt-4 text-xs sm:text-sm w-full flex flex-col gap-2">
                                {cartItems.map((item, idx) => {
                                    const meta = getMeta(item.ma_bien_the);
                                    return (
                                        <div key={idx} className="flex items-center justify-between gap-2">
                                            <p className="truncate">{meta.ten_san_pham} x<span>{item.so_luong}</span></p>
                                            <p className="shrink-0">{(item.so_luong * item.don_gia).toLocaleString('vi-VN')} đ</p>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="mt-4 text-xs sm:text-sm w-full flex items-center justify-between">
                                <p>Tạm tính</p>
                                <p>{totalPrice.toLocaleString('vi-VN')} đ</p>
                            </div>

                            <div className="mt-3 text-xs sm:text-sm w-full flex items-center justify-between">
                                <p>Vận chuyển</p>
                                <p className={shippingFee === 0 ? 'text-green-500 font-semibold' : ''}>
                                    {shippingFee === 0 ? 'Miễn phí' : `${shippingFee.toLocaleString('vi-VN')} đ`}
                                </p>
                            </div>

                            <div className="text-base mt-4 pt-3 border-t border-gray-100 w-full flex items-center justify-between">
                                <p className="font-bold">Tổng cộng</p>
                                <p className="font-bold text-orange-400">{orderTotal.toLocaleString('vi-VN')} đ</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="mt-auto">
                <Footer/>
            </div>
        </div>
    );
}

export default CheckOut;