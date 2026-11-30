import Footer from "../layouts/Footer";
import NavBar from "../layouts/NavBar";
import { Link, Route, Routes, useNavigate } from "react-router-dom";
import { useState, useEffect, useMemo, useRef } from "react";
import { checkout, createMomoPayment, createVnpayPayment, generateIdempotencyKey } from "../services/orderApiService";
import { getPublicSettings } from "../services/storefrontSettingsService";
import { getPublicProducts, getEffectivePrice, FALLBACK_PRODUCT_IMAGE } from "../services/storefrontProductService";
import { getMembership, getProfile as getLoyaltyProfile, listAddresses } from "../services/loyaltyService";
import { clearGuestCart, isCustomerLoggedIn, loadActiveCart, showToast } from "../utils/cartHelper";

const DEFAULT_BASE_SHIPPING_FEE = 35000;
const DEFAULT_FREE_SHIPPING_THRESHOLD = 500000;

// Đồng bộ phương thức thanh toán với bảng phuongthucthanhtoan (1=COD, 2=VietQR, 3=MoMo, 4=VNPay)
const DEFAULT_PAYMENT_OPTIONS = [
    { code: 'cod', name: 'Thanh toán khi nhận hàng (COD)', description: null },
    { code: 'bank_transfer', name: 'Chuyển khoản ngân hàng (VietQR)', description: null },
    { code: 'momo', name: 'Ví điện tử MoMo', description: null },
    { code: 'vnpay', name: 'VNPay QR / Thẻ ATM', description: null },
];

const PAYMENT_METHOD_IDS = {
    cod: 1,
    bank_transfer: 2,
    bank: 2,
    momo: 3,
    vnpay: 4,
};

const getStoredMeta = (ma_bien_the) => {
    let metadata = {};
    try {
        const stored = localStorage.getItem('variant_metadata');
        if (stored) metadata = JSON.parse(stored);
    } catch {}
    return {
        ten_san_pham: `Sản phẩm #${ma_bien_the}`,
        thuong_hieu: 'StepStyle',
        don_gia: null,
        kich_co: '',
        mau_sac: '',
        hinh_anh: FALLBACK_PRODUCT_IMAGE,
        ...(metadata[ma_bien_the] || {}),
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
            showToast('Bạn cần đăng nhập trước khi thanh toán', 'error');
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

                <div className="flex flex-col-reverse sm:flex-row mt-5 gap-3">
                    <Link to='/checkout/info' className="w-full sm:w-1/2 flex items-center justify-center p-3 border border-gray-300 rounded-xl font-bold">Quay lại</Link>
                    <button onClick={handleToGoCheckOut} className="cursor-pointer w-full sm:w-1/2 flex items-center justify-center p-3 bg-orange-400 hover:bg-orange-500 rounded-xl text-white font-bold">Tiếp tục</button>
                </div>
            </div>
        </>
    );
}

function Confirmation({ info, paymentMethod, paymentOptions, cartItems, hasMissingPrice, handleCheckout, isSubmitting, checkoutError }) {
    const paymentName = paymentOptions.find(option => option.code === paymentMethod)?.name || '';
    return(
        <>
            <p className="font-bold">Xác nhận đơn hàng</p>
            <div>
                {cartItems.map((item, index) => (
                    <div key={item.ma_bien_the || index} className="mt-4 border-b border-gray-200 pb-4 flex items-start sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <img className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0" src={item.hinh_anh} alt={item.ten_san_pham} />
                            <div className="min-w-0">
                                <p className="font-bold text-sm sm:text-base line-clamp-2">{item.ten_san_pham}</p>
                                <p className="text-xs text-gray-500">Size {item.kich_co || '-'} - <span>{item.mau_sac || '-'}</span> x{item.so_luong}</p>
                            </div>
                        </div>

                        <div className="shrink-0 font-semibold text-sm sm:text-base">
                            {item.hasValidPrice
                                ? `${(item.so_luong * item.don_gia).toLocaleString('vi-VN')} đ`
                                : <span className="text-red-500 text-xs">Không có dữ liệu giá</span>}
                        </div>
                    </div>
                ))}

                <div className="mt-4 border-b border-gray-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm sm:text-base">
                    <p className="text-gray-500">Giao đến</p>
                    <p className="font-bold text-left sm:text-right">{info.ten_nguoi_nhan} - {info.so_dien_thoai_nhan}<br/>{info.dia_chi_giao_hang || "Chưa nhập địa chỉ"}</p>
                </div>

                <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm sm:text-base">
                    <p className="text-gray-500">Thanh toán</p>
                    <p className="font-bold">{paymentName}</p>
                </div>

                {hasMissingPrice && (
                    <div
                        role="alert"
                        className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
                    >
                        Không tải được giá bán thực tế của một số sản phẩm trong giỏ hàng. Vui lòng tải lại trang trước khi đặt hàng.
                    </div>
                )}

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
                        disabled={isSubmitting || hasMissingPrice}
                        aria-busy={isSubmitting}
                        className={`w-full sm:w-1/2 flex items-center justify-center gap-2 p-3 rounded-xl text-white font-bold transition ${
                            isSubmitting || hasMissingPrice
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
    const [products, setProducts] = useState([]);
    const [membership, setMembership] = useState(null);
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
        const fetchCartAndProducts = async () => {
            try {
                const [cartRes, prodList] = await Promise.all([
                    loadActiveCart(),
                    getPublicProducts().catch((err) => {
                        console.error("Không tải được danh sách sản phẩm từ DB:", err);
                        return [];
                    }),
                ]);
                if (cartRes && cartRes.data) setCart(cartRes.data);
                else setCart(null);
                if (Array.isArray(prodList)) setProducts(prodList);
            } catch (error) {
                console.error("Không tải được giỏ hàng:", error);
            }
        };
        fetchCartAndProducts();
    }, []);

    useEffect(() => {
        if (!isCustomerLoggedIn()) return;
        let active = true;

        const fetchLoggedInProfile = async () => {
            const [profileRes, addressesRes, membershipRes] = await Promise.allSettled([
                getLoyaltyProfile(),
                listAddresses(),
                getMembership(),
            ]);
            if (!active) return;

            const profile = profileRes.status === 'fulfilled' ? profileRes.value : null;
            const addresses =
                addressesRes.status === 'fulfilled' && Array.isArray(addressesRes.value)
                    ? addressesRes.value
                    : [];
            if (membershipRes.status === 'fulfilled' && membershipRes.value) {
                setMembership(membershipRes.value);
            }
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

    // Ánh xạ ma_bien_the -> dữ liệu sản phẩm thật từ DB (không dùng giá giả mặc định)
    const variantLookup = useMemo(() => {
        const map = {};
        for (const product of products) {
            for (const variant of product.danh_sach_bien_the || []) {
                map[Number(variant.ma_bien_the)] = { product, variant };
            }
        }
        return map;
    }, [products]);

    const cartItems = useMemo(() => {
        return (cart?.items || []).map((item) => {
            const dbEntry = variantLookup[Number(item.ma_bien_the)];
            const fallbackMeta = getStoredMeta(item.ma_bien_the);

            if (dbEntry) {
                const { product, variant } = dbEntry;
                const effectivePrice = getEffectivePrice(product);
                const hasValidPrice = Number.isFinite(effectivePrice) && effectivePrice > 0;
                return {
                    ...item,
                    ten_san_pham: product.ten_san_pham,
                    kich_co: String(variant.kich_co || ''),
                    mau_sac: variant.mau_sac || '',
                    hinh_anh: variant.hinh_anh_bien_the || product.hinh_anh_dai_dien || FALLBACK_PRODUCT_IMAGE,
                    don_gia: hasValidPrice ? effectivePrice : null,
                    hasValidPrice,
                };
            }

            const rawPrice = item.don_gia ?? fallbackMeta.don_gia;
            const parsedPrice = rawPrice !== undefined && rawPrice !== null ? Number(rawPrice) : NaN;
            const hasValidPrice = Number.isFinite(parsedPrice) && parsedPrice > 0;

            return {
                ...item,
                ten_san_pham: item.ten_san_pham || fallbackMeta.ten_san_pham,
                kich_co: String(item.kich_co || fallbackMeta.kich_co || ''),
                mau_sac: item.mau_sac || fallbackMeta.mau_sac || '',
                hinh_anh: item.hinh_anh || fallbackMeta.hinh_anh || FALLBACK_PRODUCT_IMAGE,
                don_gia: hasValidPrice ? parsedPrice : null,
                hasValidPrice,
            };
        });
    }, [cart, variantLookup]);

    const hasMissingPrice = cartItems.some((item) => !item.hasValidPrice);
    const totalItems = cartItems.reduce((acc, item) => acc + Number(item.so_luong || 0), 0);
    const totalPrice = cartItems.reduce(
        (acc, item) => acc + Number(item.so_luong || 0) * Number(item.don_gia || 0),
        0
    );

    // Chỉ giữ các phương thức thanh toán được hỗ trợ và khớp ID trong DB phuongthucthanhtoan
    const paymentOptions = useMemo(() => {
        if (!storeSettings) return DEFAULT_PAYMENT_OPTIONS;
        const supported = (storeSettings.payment_methods ?? []).filter(
            (option) => PAYMENT_METHOD_IDS[option.code] !== undefined
        );
        return supported.length > 0 ? supported : DEFAULT_PAYMENT_OPTIONS;
    }, [storeSettings]);
    const paymentMethod = paymentOptions.some(option => option.code === selectedPayment)
        ? selectedPayment
        : (paymentOptions[0]?.code ?? 'cod');

    // Tính phí vận chuyển và giảm giá VIP đồng nhất với Backend OrderController::checkout()
    const vipPercent = Math.max(0, Math.min(100, Number(membership?.phan_tram_giam || 0)));
    const vipDiscount = Math.round((totalPrice * vipPercent) / 100);
    const shippingFee = useMemo(() => {
        if (totalItems === 0) return 0;
        if (membership?.mien_phi_van_chuyen) return 0;
        const base = Number(storeSettings?.base_shipping_fee ?? DEFAULT_BASE_SHIPPING_FEE);
        const threshold = Number(
            storeSettings?.free_shipping_threshold ?? DEFAULT_FREE_SHIPPING_THRESHOLD
        );
        return threshold > 0 && totalPrice >= threshold ? 0 : base;
    }, [storeSettings, membership, totalItems, totalPrice]);
    const orderTotal = Math.max(0, totalPrice + shippingFee - vipDiscount);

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

        if (hasMissingPrice) {
            setCheckoutError('Không lấy được giá sản phẩm từ hệ thống. Vui lòng tải lại trang.');
            return;
        }

        isSubmittingRef.current = true;
        setIsSubmitting(true);
        setCheckoutError('');

        try {
            const ma_phuong_thuc = PAYMENT_METHOD_IDS[paymentMethod] ?? 1;

            const items = cartItems.map((i) => ({
                ma_bien_the: i.ma_bien_the,
                ten_san_pham: i.ten_san_pham,
                kich_co: i.kich_co,
                mau_sac: i.mau_sac,
                so_luong: i.so_luong,
                don_gia: i.don_gia,
            }));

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
                                <Route path="/confirm" element={<Confirmation info={info} paymentMethod={paymentMethod} paymentOptions={paymentOptions} cartItems={cartItems} hasMissingPrice={hasMissingPrice} handleCheckout={handleCheckout} isSubmitting={isSubmitting} checkoutError={checkoutError} />} />
                            </Routes>
                        </div>

                        <div className="w-full lg:w-1/3 bg-white rounded-xl p-4 sm:p-5 h-fit shadow-2xs">
                            <p className="font-bold">Đơn hàng (<span>{totalItems}</span> sản phẩm)</p>

                            <div className="pb-4 border-b mt-4 text-xs sm:text-sm w-full flex flex-col gap-2">
                                {cartItems.map((item, idx) => (
                                    <div key={item.ma_bien_the || idx} className="flex items-center justify-between gap-2">
                                        <p className="truncate">{item.ten_san_pham} x<span>{item.so_luong}</span></p>
                                        <p className="shrink-0">
                                            {item.hasValidPrice
                                                ? `${(item.so_luong * item.don_gia).toLocaleString('vi-VN')} đ`
                                                : <span className="text-red-500 text-xs">Chưa có giá</span>}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-4 text-xs sm:text-sm w-full flex items-center justify-between">
                                <p>Tạm tính</p>
                                <p>{totalPrice.toLocaleString('vi-VN')} đ</p>
                            </div>

                            {vipDiscount > 0 && (
                                <div className="mt-3 text-xs sm:text-sm w-full flex items-center justify-between text-emerald-600">
                                    <p>Ưu đãi VIP ({vipPercent}%)</p>
                                    <p>-{vipDiscount.toLocaleString('vi-VN')} đ</p>
                                </div>
                            )}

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