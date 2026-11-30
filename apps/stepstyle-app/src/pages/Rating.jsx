import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Footer from '../layouts/Footer';
import NavBar from '../layouts/NavBar';
import StarRating from '../components/aftersales/StarRating';
import ConfirmModal from '../components/aftersales/ConfirmModal';
import { getMyOrders } from '../services/orderApiService';
import { FALLBACK_PRODUCT_IMAGE } from '../services/storefrontProductService';
import {
  STAR_LABELS,
  afterSalesErrorMessage,
  createReview,
  deleteReview,
  formatDateTimeVN,
  formatDateVN,
  getCurrentUserDisplayName,
  getProductReviewSummary,
  listReviews,
  readAfterSalesContext,
  saveAfterSalesContext,
  updateReview,
} from '../services/afterSalesService';
import { isCustomerLoggedIn, showToast } from '../utils/cartHelper';

const EMPTY_SUMMARY = {
  ma_san_pham: null,
  avg_rating: 0,
  review_count: 0,
  rating_breakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
};

function Rating() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const loggedIn = isCustomerLoggedIn();
  const displayName = useMemo(() => getCurrentUserDisplayName(), []);
  const cachedContext = useMemo(() => readAfterSalesContext(), []);
  const navState = location.state || {};

  const queryOrderId = Number(searchParams.get('orderId') || navState.order?.ma_don_hang || 0);
  const queryProductId = Number(
    searchParams.get('productId') || navState.productId || navState.item?.ma_san_pham || 0
  );

  // Danh sách đơn hàng & mã người dùng của tài khoản đang đăng nhập (ẩn hoàn toàn khỏi giao diện)
  const [orders, setOrders] = useState(() => {
    const initial = [];
    if (navState.order?.ma_don_hang) initial.push(navState.order);
    for (const o of cachedContext.orders || []) {
      if (o?.ma_don_hang && !initial.some((x) => Number(x.ma_don_hang) === Number(o.ma_don_hang))) {
        initial.push(o);
      }
    }
    return initial;
  });
  const [currentUserId, setCurrentUserId] = useState(() => {
    const uid = navState.userId || navState.order?.ma_nguoi_dung || cachedContext.userId || null;
    return uid ? Number(uid) : null;
  });
  const [loadingOrders, setLoadingOrders] = useState(loggedIn);

  const [selectedKey, setSelectedKey] = useState('');
  const [soSao, setSoSao] = useState(5);
  const [noiDung, setNoiDung] = useState('');

  const [myReviews, setMyReviews] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [reviews, setReviews] = useState([]);
  const [starFilter, setStarFilter] = useState('');
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Tự động tải danh sách đơn hàng thuộc tài khoản đang đăng nhập
  useEffect(() => {
    if (!loggedIn) {
      setLoadingOrders(false);
      return;
    }
    let active = true;
    const fetchAccountOrders = async () => {
      setLoadingOrders(true);
      try {
        const res = await getMyOrders();
        const list = Array.isArray(res?.data) ? res.data : [];
        if (!active) return;
        setOrders(list);
        const uid = list[0]?.ma_nguoi_dung ? Number(list[0].ma_nguoi_dung) : currentUserId;
        if (uid) {
          setCurrentUserId(uid);
          saveAfterSalesContext({ userId: uid, orders: list });
        }
      } catch (err) {
        if (err?.response?.status === 401 && active) {
          navigate('/login');
        }
      } finally {
        if (active) setLoadingOrders(false);
      }
    };
    fetchAccountOrders();
    return () => {
      active = false;
    };
  }, [loggedIn, navigate]);

  // Danh sách sản phẩm thuộc các đơn hàng đã giao thành công (mỗi sản phẩm trong 1 đơn chỉ xuất hiện 1 lần)
  const deliveredProducts = useMemo(() => {
    const result = [];
    const seen = new Set();
    const deliveredOrders = orders.filter((o) => o.trang_thai_don_hang === 'DELIVERED');

    for (const order of deliveredOrders) {
      for (const item of order.items || []) {
        const pid = Number(item.ma_san_pham || 0);
        if (!pid) continue;
        const key = `${order.ma_don_hang}-${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({
          key,
          orderId: Number(order.ma_don_hang),
          productId: pid,
          order,
          item,
          ten_san_pham: item.ten_san_pham || 'Sản phẩm đã mua',
          kich_co: item.kich_co || '',
          mau_sac: item.mau_sac || '',
          hinh_anh: item.hinh_anh || FALLBACK_PRODUCT_IMAGE,
          ngay_dat: order.ngay_dat || null,
        });
      }
    }
    return result;
  }, [orders]);

  // Tải toàn bộ đánh giá của chính tài khoản đang đăng nhập để gắn nhãn "Đã đánh giá"
  const loadMyReviews = useCallback(async () => {
    if (!currentUserId) {
      setMyReviews([]);
      return;
    }
    try {
      const data = await listReviews({ ma_nguoi_dung: currentUserId });
      setMyReviews(data);
    } catch {
      setMyReviews([]);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadMyReviews();
  }, [loadMyReviews]);

  const findMyReview = useCallback(
    (orderIdVal, productIdVal) =>
      myReviews.find(
        (r) =>
          Number(r.ma_don_hang) === Number(orderIdVal) &&
          Number(r.ma_san_pham) === Number(productIdVal)
      ) || null,
    [myReviews]
  );

  // Tự động chọn sản phẩm phù hợp nhất khi danh sách sản phẩm đã giao được tải xong
  useEffect(() => {
    if (deliveredProducts.length === 0) {
      setSelectedKey('');
      return;
    }
    // Giữ nguyên nếu key đang chọn vẫn hợp lệ
    if (selectedKey && deliveredProducts.some((p) => p.key === selectedKey)) {
      return;
    }
    // Ưu tiên đúng sản phẩm từ trang Đơn hàng truyền sang
    if (queryOrderId && queryProductId) {
      const exact = deliveredProducts.find(
        (p) => p.orderId === queryOrderId && p.productId === queryProductId
      );
      if (exact) {
        setSelectedKey(exact.key);
        return;
      }
    }
    if (queryOrderId) {
      const fromOrder = deliveredProducts.find((p) => p.orderId === queryOrderId);
      if (fromOrder) {
        setSelectedKey(fromOrder.key);
        return;
      }
    }
    if (queryProductId) {
      const fromProduct = deliveredProducts.find((p) => p.productId === queryProductId);
      if (fromProduct) {
        setSelectedKey(fromProduct.key);
        return;
      }
    }
    // Mặc định ưu tiên sản phẩm chưa đánh giá đầu tiên
    const firstUnreviewed = deliveredProducts.find((p) => !findMyReview(p.orderId, p.productId));
    setSelectedKey((firstUnreviewed || deliveredProducts[0]).key);
  }, [deliveredProducts, selectedKey, queryOrderId, queryProductId, findMyReview]);

  const selectedEntry = useMemo(
    () => deliveredProducts.find((p) => p.key === selectedKey) || null,
    [deliveredProducts, selectedKey]
  );

  const existingReview = useMemo(() => {
    if (!selectedEntry) return null;
    return findMyReview(selectedEntry.orderId, selectedEntry.productId);
  }, [selectedEntry, findMyReview]);

  // Nạp tổng quan điểm & danh sách đánh giá cho sản phẩm đang chọn từ after-sales-service
  const loadProductReviews = useCallback(async () => {
    if (!selectedEntry?.productId) {
      setSummary(EMPTY_SUMMARY);
      setReviews([]);
      return;
    }
    setLoadingReviews(true);
    try {
      const [sumRes, listRes] = await Promise.all([
        getProductReviewSummary(selectedEntry.productId).catch(() => EMPTY_SUMMARY),
        listReviews({
          ma_san_pham: selectedEntry.productId,
          ...(starFilter ? { so_sao: Number(starFilter) } : {}),
        }).catch(() => []),
      ]);
      setSummary(sumRes || EMPTY_SUMMARY);
      setReviews(Array.isArray(listRes) ? listRes : []);
    } finally {
      setLoadingReviews(false);
    }
  }, [selectedEntry?.productId, starFilter]);

  useEffect(() => {
    loadProductReviews();
  }, [loadProductReviews]);

  // Đồng bộ form sao & nội dung khi đổi sản phẩm hoặc có đánh giá sẵn
  useEffect(() => {
    if (existingReview) {
      setSoSao(Number(existingReview.so_sao) || 5);
      setNoiDung(existingReview.noi_dung || '');
    } else {
      setSoSao(5);
      setNoiDung('');
    }
  }, [existingReview?.ma_danh_gia, selectedKey]);

  const handleSelectProduct = (entry) => {
    setSelectedKey(entry.key);
    setStarFilter('');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentUserId || !selectedEntry) {
      setErrorMsg('Vui lòng chọn một sản phẩm đã được giao thành công để đánh giá.');
      return;
    }
    if (soSao < 1 || soSao > 5) {
      setErrorMsg('Vui lòng chọn mức độ hài lòng từ 1 đến 5 sao.');
      return;
    }

    setSubmitting(true);
    try {
      if (existingReview) {
        await updateReview(
          existingReview.ma_danh_gia,
          { so_sao: soSao, noi_dung: noiDung.trim() || null },
          currentUserId
        );
        setSuccessMsg('Đánh giá của bạn đã được cập nhật thành công.');
        showToast('Đã cập nhật đánh giá thành công');
      } else {
        await createReview(
          {
            ma_nguoi_dung: currentUserId,
            ma_san_pham: selectedEntry.productId,
            ma_don_hang: selectedEntry.orderId,
            so_sao: soSao,
            noi_dung: noiDung.trim() || null,
          },
          currentUserId
        );
        setSuccessMsg('Cảm ơn bạn đã đánh giá!\nNhận xét của bạn đã được ghi nhận thành công.');
        showToast('Gửi đánh giá thành công');
      }
      await Promise.all([loadMyReviews(), loadProductReviews()]);
    } catch (err) {
      const msg = afterSalesErrorMessage(err);
      setErrorMsg(msg);
      showToast(msg.split('\n')[0], 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReview = () => {
    if (!existingReview || !currentUserId) return;
    setDeleteConfirmOpen(true);
  };

  const executeDeleteReview = async () => {
    if (!existingReview || !currentUserId) return;
    setErrorMsg('');
    setSuccessMsg('');
    setDeleting(true);
    try {
      await deleteReview(existingReview.ma_danh_gia, currentUserId);
      setSoSao(5);
      setNoiDung('');
      setSuccessMsg('Đánh giá của bạn đã được xóa.');
      showToast('Đã xóa đánh giá');
      await Promise.all([loadMyReviews(), loadProductReviews()]);
    } catch (err) {
      const msg = afterSalesErrorMessage(err);
      setErrorMsg(msg);
      showToast(msg.split('\n')[0], 'error');
    } finally {
      setDeleting(false);
      setDeleteConfirmOpen(false);
    }
  };

  const totalCount = Number(summary?.review_count || 0);
  const avgRating = Number(summary?.avg_rating || 0);
  const breakdown = summary?.rating_breakdown || EMPTY_SUMMARY.rating_breakdown;

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <NavBar />

      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex-1 space-y-6">
        {/* Breadcrumb & Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs sm:text-sm text-gray-500">
              <Link to="/home" className="hover:underline">Trang chủ</Link> /{' '}
              <Link to="/order" className="hover:underline">Đơn hàng của tôi</Link> /{' '}
              <span className="text-gray-900 font-semibold">Đánh giá sản phẩm</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
              Đánh giá sản phẩm
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/order"
              className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition"
            >
              ← Đơn hàng của tôi
            </Link>
            <button
              type="button"
              onClick={() =>
                navigate('/after-sales', {
                  state: {
                    order: selectedEntry?.order || undefined,
                    orders,
                    item: selectedEntry?.item || undefined,
                    userId: currentUserId || undefined,
                    initialType: 'EXCHANGE',
                  },
                })
              }
              className="cursor-pointer px-4 py-2 rounded-xl bg-orange-50 border border-orange-200 text-sm font-semibold text-orange-600 hover:bg-orange-100 transition"
            >
              Yêu cầu đổi trả / hỗ trợ
            </button>
          </div>
        </div>

        {/* Chưa đăng nhập */}
        {!loggedIn ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 sm:p-10 text-center space-y-4 shadow-2xs">
            <h2 className="text-xl font-bold text-gray-900">Vui lòng đăng nhập để đánh giá sản phẩm</h2>
            <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
              Chỉ tài khoản đã mua hàng và có sản phẩm ở trạng thái{' '}
              <b className="text-gray-900">Giao thành công</b> mới có thể gửi đánh giá.
            </p>
            <div className="pt-2">
              <Link
                to="/login"
                className="inline-block px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition"
              >
                Đăng nhập ngay
              </Link>
            </div>
          </div>
        ) : loadingOrders && deliveredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-gray-500 text-sm">
            Đang tải danh sách sản phẩm đã giao thành công của bạn...
          </div>
        ) : deliveredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 sm:p-10 text-center space-y-4 shadow-2xs">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center mx-auto">
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
                />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-900">
              Bạn chưa có sản phẩm nào đủ điều kiện đánh giá
            </h2>
            <p className="text-sm text-gray-600 max-w-lg mx-auto leading-relaxed">
              Chỉ những sản phẩm thuộc đơn hàng ở trạng thái{' '}
              <b className="text-emerald-700">Giao thành công</b> mới có thể gửi đánh giá.
              <br />
              Nếu bạn đã nhận được hàng, hãy vào mục <b className="text-gray-900">Đơn hàng của tôi</b> và bấm{' '}
              <b className="text-orange-600">Đã nhận được hàng</b> để mở khóa đánh giá ngay.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/order"
                className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition"
              >
                Xem đơn hàng của tôi
              </Link>
              <Link
                to="/products"
                className="px-5 py-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-sm font-semibold transition"
              >
                Khám phá sản phẩm
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Chọn sản phẩm đã giao thành công để đánh giá */}
            <div className="bg-white rounded-2xl border border-gray-100 p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-gray-900">
                    Chọn sản phẩm đã giao thành công để đánh giá
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Chọn một sản phẩm bên dưới để viết mới hoặc chỉnh sửa đánh giá của bạn.
                  </p>
                </div>
                <span className="text-xs font-semibold px-3 py-1 rounded-full bg-orange-50 text-orange-600">
                  {deliveredProducts.length} sản phẩm đã mua
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {deliveredProducts.map((entry) => {
                  const isSelected = entry.key === selectedKey;
                  const reviewed = findMyReview(entry.orderId, entry.productId);
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => handleSelectProduct(entry)}
                      className={`cursor-pointer flex items-center gap-3 p-3 rounded-xl border text-left transition ${
                        isSelected
                          ? 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-300'
                          : 'border-gray-200 hover:border-orange-300 bg-white'
                      }`}
                    >
                      <img
                        src={entry.hinh_anh}
                        alt={entry.ten_san_pham}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                        }}
                        className="w-16 h-16 rounded-xl object-cover bg-gray-100 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900 line-clamp-1">
                          {entry.ten_san_pham}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">
                          {[
                            entry.kich_co ? `Size ${entry.kich_co}` : '',
                            entry.mau_sac || '',
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          {reviewed ? (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Đã đánh giá {reviewed.so_sao}★
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                              Chưa đánh giá
                            </span>
                          )}
                          {entry.ngay_dat && (
                            <span className="text-[11px] text-gray-400">
                              Mua {formatDateVN(entry.ngay_dat)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nội dung chính: Thống kê sản phẩm (Trái) + Form đánh giá (Phải) */}
            {selectedEntry && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Cột trái: Tổng quan điểm đánh giá */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-orange-500">
                        Tổng quan đánh giá
                      </p>
                      <h2 className="text-lg font-bold text-gray-900 mt-0.5 line-clamp-2">
                        {selectedEntry.ten_san_pham}
                      </h2>
                    </div>
                    <Link
                      to={`/detail/${selectedEntry.productId}`}
                      className="text-xs font-semibold text-orange-500 hover:underline shrink-0"
                    >
                      Xem sản phẩm →
                    </Link>
                  </div>

                  <div className="overflow-hidden rounded-2xl bg-gray-100">
                    <img
                      className="w-full h-56 object-cover"
                      src={selectedEntry.hinh_anh}
                      alt={selectedEntry.ten_san_pham}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                      }}
                    />
                  </div>

                  {/* Điểm trung bình */}
                  <div className="flex items-center gap-4 p-4 rounded-xl bg-orange-50/60 border border-orange-100">
                    <div className="text-center pr-4 border-r border-orange-200">
                      <p className="text-4xl font-extrabold text-orange-500 leading-none">
                        {totalCount > 0 ? avgRating.toFixed(1) : '0.0'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">trên 5.0</p>
                    </div>
                    <div>
                      <StarRating value={avgRating} size={22} />
                      <p className="text-sm text-gray-600 mt-1">
                        {loadingReviews
                          ? 'Đang tải thống kê...'
                          : `${totalCount} lượt đánh giá đã xác minh`}
                      </p>
                    </div>
                  </div>

                  {/* Phân bổ 5 -> 1 sao */}
                  <div className="space-y-2.5">
                    {[5, 4, 3, 2, 1].map((star) => {
                      const count = Number(breakdown[String(star)] || 0);
                      const percent = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                      const active = String(starFilter) === String(star);

                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setStarFilter(active ? '' : String(star))}
                          className={`w-full flex items-center gap-3 px-2 py-1 rounded-lg transition cursor-pointer ${
                            active ? 'bg-orange-50 ring-1 ring-orange-300' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span className="text-xs font-bold text-gray-700 w-10 text-left shrink-0">
                            {star} sao
                          </span>
                          <div className="flex-1 bg-gray-200 rounded-full h-2 overflow-hidden">
                            <div
                              className="bg-orange-400 h-2 rounded-full transition-all"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-gray-600 w-16 text-right shrink-0">
                            {percent}% ({count})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cột phải: Form gửi / chỉnh sửa đánh giá */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-gray-100">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-gray-900">
                        {existingReview ? 'Chỉnh sửa đánh giá của bạn' : 'Viết đánh giá sản phẩm'}
                      </h2>
                      <p className="text-xs sm:text-sm text-gray-500 mt-1 leading-relaxed">
                        Chia sẻ cảm nhận thực tế của bạn sau khi nhận hàng.
                        <br />
                        Đánh giá áp dụng cho sản phẩm thuộc đơn hàng <b className="text-gray-700">đã giao thành công</b> và bạn có thể chỉnh sửa lại bất kỳ lúc nào.
                      </p>
                    </div>
                    {existingReview && (
                      <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200 shrink-0">
                        Đã đánh giá
                      </span>
                    )}
                  </div>

                  {/* Thẻ sản phẩm đang đánh giá */}
                  <div className="mt-4 flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-gray-200/80">
                    <img
                      src={selectedEntry.hinh_anh}
                      alt={selectedEntry.ten_san_pham}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                      }}
                      className="w-12 h-12 rounded-lg object-cover bg-gray-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-gray-900 truncate">
                        {selectedEntry.ten_san_pham}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {[
                          selectedEntry.kich_co ? `Size ${selectedEntry.kich_co}` : '',
                          selectedEntry.mau_sac ? `Màu ${selectedEntry.mau_sac}` : '',
                          selectedEntry.ngay_dat ? `Đặt mua ngày ${formatDateVN(selectedEntry.ngay_dat)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm whitespace-pre-line leading-relaxed">
                      {errorMsg}
                    </div>
                  )}
                  {successMsg && (
                    <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm whitespace-pre-line leading-relaxed">
                      {successMsg}
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="mt-5 space-y-5">
                    {/* Chọn số sao */}
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-2">
                        Mức độ hài lòng của bạn *
                      </label>
                      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-gray-200 bg-gray-50/50">
                        <StarRating
                          value={soSao}
                          interactive
                          onChange={setSoSao}
                          size={30}
                          showLabel
                        />
                        <span className="text-xs text-gray-500 ml-auto font-medium">
                          {soSao}/5 — {STAR_LABELS[soSao]}
                        </span>
                      </div>
                    </div>

                    {/* Nội dung nhận xét */}
                    <div>
                      <label
                        htmlFor="review-content"
                        className="block text-sm font-bold text-gray-800 mb-2"
                      >
                        Nhận xét chi tiết (không bắt buộc)
                      </label>
                      <textarea
                        id="review-content"
                        rows={5}
                        value={noiDung}
                        onChange={(e) => setNoiDung(e.target.value)}
                        placeholder="Chia sẻ trải nghiệm của bạn về chất lượng giày, độ êm chân, form size, đóng gói..."
                        className="w-full border border-gray-300 rounded-xl p-3.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition"
                      />
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-100">
                      <div>
                        {existingReview && (
                          <button
                            type="button"
                            disabled={deleting || submitting}
                            onClick={handleDeleteReview}
                            className="cursor-pointer px-4 py-2.5 rounded-xl border border-red-300 text-red-600 hover:bg-red-50 text-sm font-bold transition disabled:opacity-50"
                          >
                            {deleting ? 'Đang xóa...' : 'Xóa đánh giá'}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => navigate('/order')}
                          className="cursor-pointer px-5 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 text-sm font-semibold transition"
                        >
                          Quay lại
                        </button>
                        <button
                          type="submit"
                          disabled={submitting || deleting}
                          className="cursor-pointer px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold shadow-xs transition disabled:opacity-50"
                        >
                          {submitting
                            ? 'Đang lưu...'
                            : existingReview
                              ? 'Cập nhật đánh giá'
                              : 'Gửi đánh giá'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Danh sách đánh giá khác của sản phẩm đang chọn */}
            {selectedEntry && (
              <div className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-100">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Đánh giá từ khách hàng đã mua
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Nhận xét thực tế cho sản phẩm <b className="text-gray-700">{selectedEntry.ten_san_pham}</b>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['', '5', '4', '3', '2', '1'].map((val) => {
                      const active = starFilter === val;
                      return (
                        <button
                          key={val || 'all'}
                          type="button"
                          onClick={() => setStarFilter(val)}
                          className={`cursor-pointer px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                            active
                              ? 'bg-orange-500 text-white border-orange-500'
                              : 'bg-white text-gray-600 border-gray-200 hover:border-orange-300'
                          }`}
                        >
                          {val ? `${val} ★` : 'Tất cả'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {loadingReviews ? (
                  <p className="py-8 text-center text-sm text-gray-500">Đang tải đánh giá...</p>
                ) : reviews.length === 0 ? (
                  <p className="py-8 text-center text-sm text-gray-500">
                    {starFilter
                      ? `Chưa có đánh giá ${starFilter} sao cho sản phẩm này.`
                      : 'Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ cảm nhận!'}
                  </p>
                ) : (
                  <div className="divide-y divide-gray-100 mt-2">
                    {reviews.map((rev) => {
                      const isMine = currentUserId && Number(rev.ma_nguoi_dung) === Number(currentUserId);
                      return (
                        <div key={rev.ma_danh_gia} className="py-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <StarRating value={rev.so_sao} size={16} />
                              <span className="text-sm font-bold text-gray-900">
                                {isMine ? displayName : 'Khách hàng đã mua hàng'}
                              </span>
                              {isMine && (
                                <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-600 text-[11px] font-bold">
                                  Của bạn
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                                ✓ Đã mua hàng
                              </span>
                            </div>
                            <span className="text-xs text-gray-400">
                              {formatDateTimeVN(rev.ngay_tao)}
                            </span>
                          </div>
                          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                            {rev.noi_dung || (
                              <span className="italic text-gray-400">
                                Khách hàng không để lại nhận xét chi tiết.
                              </span>
                            )}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        open={deleteConfirmOpen}
        title="Xác nhận xóa đánh giá"
        description="Bạn chắc chắn muốn xóa đánh giá này? Hành động này không thể hoàn tác."
        confirmLabel="Xóa đánh giá"
        tone="danger"
        loading={deleting}
        onConfirm={executeDeleteReview}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      <Footer />
    </div>
  );
}

export default Rating;
