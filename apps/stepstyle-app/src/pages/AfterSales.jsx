import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Footer from '../layouts/Footer';
import NavBar from '../layouts/NavBar';
import StarRating from '../components/aftersales/StarRating';
import ConfirmModal from '../components/aftersales/ConfirmModal';
import ExchangeVariantPicker from '../components/aftersales/ExchangeVariantPicker';
import { getMyOrders } from '../services/orderApiService';
import {
  FALLBACK_PRODUCT_IMAGE,
  getPublicProductById,
  getPublicProducts,
} from '../services/storefrontProductService';
import {
  REQUEST_STATUSES,
  REQUEST_TYPES,
  afterSalesErrorMessage,
  cancelAfterSalesRequest,
  createAfterSalesRequest,
  deleteAfterSalesRequest,
  deleteReview,
  formatDateTimeVN,
  formatDateVN,
  listAfterSalesRequests,
  listReviews,
  readAfterSalesContext,
  saveAfterSalesContext,
  updateAfterSalesRequest,
  updateReview,
} from '../services/afterSalesService';
import { isCustomerLoggedIn, showToast } from '../utils/cartHelper';

const ORDER_STATUS_VI = {
  PENDING: 'Chờ xác nhận',
  PROCESSING: 'Đang xử lý',
  SHIPPED: 'Đang giao hàng',
  DELIVERED: 'Giao thành công',
  CANCELLED: 'Đã hủy',
};

const formatOrderLabel = (order) => {
  if (!order) return 'Đơn hàng đã đặt';
  const items = order.items || [];
  const firstName = items[0]?.ten_san_pham || 'Đơn hàng';
  const extraCount = items.length > 1 ? ` (+${items.length - 1} sản phẩm khác)` : '';
  const datePart = order.ngay_dat ? ` — Đặt ngày ${formatDateVN(order.ngay_dat)}` : '';
  const statusPart = order.trang_thai_don_hang
    ? ` · ${ORDER_STATUS_VI[order.trang_thai_don_hang] || order.trang_thai_don_hang}`
    : '';
  return `${firstName}${extraCount}${datePart}${statusPart}`;
};

const formatItemLabel = (item) => {
  if (!item) return 'Sản phẩm trong đơn';
  const attrs = [
    item.kich_co ? `Size ${item.kich_co}` : '',
    item.mau_sac ? `Màu ${item.mau_sac}` : '',
    item.so_luong ? `SL: ${item.so_luong}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return attrs ? `${item.ten_san_pham} (${attrs})` : item.ten_san_pham;
};

function AfterSales() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const loggedIn = isCustomerLoggedIn();
  const cachedContext = useMemo(() => readAfterSalesContext(), []);
  const navState = location.state || {};

  const queryOrderId = Number(searchParams.get('orderId') || navState.order?.ma_don_hang || 0);
  const queryVariantId = Number(searchParams.get('variantId') || navState.item?.ma_bien_the || 0);
  const queryType = (navState.initialType || searchParams.get('type') || '').toUpperCase();
  const queryTab = searchParams.get('tab') || '';

  const [orders, setOrders] = useState(() => {
    const map = new Map();
    for (const o of cachedContext.orders || []) {
      if (o?.ma_don_hang) map.set(Number(o.ma_don_hang), o);
    }
    if (Array.isArray(navState.orders)) {
      for (const o of navState.orders) {
        if (o?.ma_don_hang) map.set(Number(o.ma_don_hang), o);
      }
    }
    if (navState.order?.ma_don_hang) {
      map.set(Number(navState.order.ma_don_hang), navState.order);
    }
    return Array.from(map.values()).sort((a, b) => Number(b.ma_don_hang) - Number(a.ma_don_hang));
  });

  // Mã người dùng mặc định theo tài khoản đang đăng nhập — không hiển thị và không cho sửa
  const [currentUserId, setCurrentUserId] = useState(() => {
    const uid = navState.userId || navState.order?.ma_nguoi_dung || cachedContext.userId || null;
    return uid ? Number(uid) : null;
  });
  const [loadingOrders, setLoadingOrders] = useState(loggedIn);

  const validInitialType = ['EXCHANGE', 'RETURN', 'SUPPORT'].includes(queryType)
    ? queryType
    : navState.order?.trang_thai_don_hang === 'DELIVERED'
      ? 'EXCHANGE'
      : 'SUPPORT';

  const [activeTab, setActiveTab] = useState(queryTab === 'reviews' ? 'reviews' : 'requests');

  // Form tạo yêu cầu hậu mãi
  const [loaiYeuCau, setLoaiYeuCau] = useState(validInitialType);
  const [maDonHang, setMaDonHang] = useState(queryOrderId ? String(queryOrderId) : '');
  const [maBienThe, setMaBienThe] = useState(queryVariantId ? String(queryVariantId) : '');
  const [maBienTheMoi, setMaBienTheMoi] = useState('');
  const [lyDo, setLyDo] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // Danh mục sản phẩm & biến thể tồn kho (phục vụ chọn đổi size/mẫu trực quan)
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Danh sách yêu cầu hậu mãi
  const [requests, setRequests] = useState([]);
  const [reqLoading, setReqLoading] = useState(false);
  const [reqError, setReqError] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [busyReqId, setBusyReqId] = useState(null);

  // Modal chỉnh sửa yêu cầu đang chờ xử lý
  const [editingRequest, setEditingRequest] = useState(null);
  const [editForm, setEditForm] = useState({
    loai_yeu_cau: 'SUPPORT',
    ma_bien_the: '',
    ma_bien_the_moi: '',
    ly_do: '',
  });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Tab Đánh giá của tôi
  const [myReviews, setMyReviews] = useState([]);
  const [revLoading, setRevLoading] = useState(false);
  const [revError, setRevError] = useState('');
  const [revStarFilter, setRevStarFilter] = useState('');
  const [editingReview, setEditingReview] = useState(null);
  const [editRevStars, setEditRevStars] = useState(5);
  const [editRevContent, setEditRevContent] = useState('');
  const [savingRev, setSavingRev] = useState(false);

  // Modal xác nhận hệ thống (hủy yêu cầu / xóa yêu cầu / xóa đánh giá)
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Tự động tải danh sách đơn hàng của tài khoản đang đăng nhập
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

  // Tải danh sách sản phẩm và tồn kho biến thể để khách xem trực quan khi đổi hàng
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    getPublicProducts()
      .then((list) => {
        if (active && Array.isArray(list)) {
          setCatalogProducts(list);
        }
      })
      .catch(() => {
        // Bỏ qua nếu dịch vụ sản phẩm tạm gián đoạn — khách vẫn gửi yêu cầu qua lý do được
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const variantsById = useMemo(() => {
    const map = new Map();
    for (const p of catalogProducts) {
      for (const v of p.danh_sach_bien_the || []) {
        if (v?.ma_bien_the) {
          map.set(Number(v.ma_bien_the), {
            ...v,
            ma_san_pham: Number(p.ma_san_pham),
            ten_san_pham: p.ten_san_pham || '',
            hinh_anh_dai_dien: p.hinh_anh_dai_dien || '',
          });
        }
      }
    }
    return map;
  }, [catalogProducts]);

  // Lọc đơn hàng đủ điều kiện theo loại yêu cầu
  const eligibleOrders = useMemo(() => {
    const requireDelivered = REQUEST_TYPES[loaiYeuCau]?.requireDelivered;
    if (requireDelivered) {
      return orders.filter((o) => o.trang_thai_don_hang === 'DELIVERED');
    }
    return orders.filter((o) => o.trang_thai_don_hang !== 'CANCELLED');
  }, [orders, loaiYeuCau]);

  // Đồng bộ đơn hàng & sản phẩm mặc định khi đổi loại yêu cầu hoặc tải xong đơn
  useEffect(() => {
    if (eligibleOrders.length === 0) {
      setMaDonHang('');
      setMaBienThe('');
      return;
    }
    const stillValid = eligibleOrders.find((o) => Number(o.ma_don_hang) === Number(maDonHang));
    if (stillValid) {
      if (maBienThe) {
        const hasVar = (stillValid.items || []).some(
          (it) => Number(it.ma_bien_the) === Number(maBienThe)
        );
        if (!hasVar) {
          setMaBienThe(
            loaiYeuCau === 'SUPPORT'
              ? ''
              : stillValid.items?.[0]?.ma_bien_the
                ? String(stillValid.items[0].ma_bien_the)
                : ''
          );
        }
      }
      return;
    }

    const fromQuery = queryOrderId
      ? eligibleOrders.find((o) => Number(o.ma_don_hang) === queryOrderId)
      : null;
    const picked = fromQuery || eligibleOrders[0];
    setMaDonHang(String(picked.ma_don_hang));
    if (queryVariantId && (picked.items || []).some((it) => Number(it.ma_bien_the) === queryVariantId)) {
      setMaBienThe(String(queryVariantId));
    } else {
      setMaBienThe(
        loaiYeuCau === 'SUPPORT'
          ? ''
          : picked.items?.[0]?.ma_bien_the
            ? String(picked.items[0].ma_bien_the)
            : ''
      );
    }
  }, [eligibleOrders, loaiYeuCau, maDonHang, maBienThe, queryOrderId, queryVariantId]);

  const selectedOrderObj = useMemo(
    () => eligibleOrders.find((o) => Number(o.ma_don_hang) === Number(maDonHang)) || null,
    [eligibleOrders, maDonHang]
  );

  const selectedOrderItem = useMemo(() => {
    if (!selectedOrderObj?.items?.length) return null;
    if (maBienThe) {
      return (
        selectedOrderObj.items.find((it) => Number(it.ma_bien_the) === Number(maBienThe)) ||
        selectedOrderObj.items[0]
      );
    }
    return selectedOrderObj.items[0];
  }, [selectedOrderObj, maBienThe]);

  // Nạp bổ sung sản phẩm đang chọn nếu chưa nằm trong cache catalogProducts
  useEffect(() => {
    const pid = Number(selectedOrderItem?.ma_san_pham || 0);
    if (!pid || catalogLoading) return;
    if (catalogProducts.some((p) => Number(p.ma_san_pham) === pid)) return;

    let active = true;
    getPublicProductById(pid)
      .then((prod) => {
        if (!active || !prod?.ma_san_pham) return;
        setCatalogProducts((prev) =>
          prev.some((x) => Number(x.ma_san_pham) === Number(prod.ma_san_pham))
            ? prev
            : [...prev, prod]
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedOrderItem?.ma_san_pham, catalogProducts, catalogLoading]);

  // Tránh giữ ma_bien_the_moi khi không còn là EXCHANGE hoặc trùng với biến thể đang chọn
  useEffect(() => {
    if (loaiYeuCau !== 'EXCHANGE') {
      if (maBienTheMoi) setMaBienTheMoi('');
      return;
    }
    if (maBienTheMoi && maBienThe && Number(maBienTheMoi) === Number(maBienThe)) {
      setMaBienTheMoi('');
    }
  }, [loaiYeuCau, maBienThe, maBienTheMoi]);

  const handleSelectOrderChange = (newOrderId) => {
    setMaDonHang(newOrderId);
    setMaBienTheMoi('');
    const found = eligibleOrders.find((o) => Number(o.ma_don_hang) === Number(newOrderId));
    if (found) {
      setMaBienThe(
        loaiYeuCau === 'SUPPORT'
          ? ''
          : found.items?.[0]?.ma_bien_the
            ? String(found.items[0].ma_bien_the)
            : ''
      );
    } else {
      setMaBienThe('');
    }
  };

  const loadRequests = useCallback(async () => {
    if (!currentUserId) {
      setRequests([]);
      return;
    }
    setReqLoading(true);
    setReqError('');
    try {
      const data = await listAfterSalesRequests({
        ma_nguoi_dung: currentUserId,
        loai_yeu_cau: filterType || undefined,
        trang_thai: filterStatus || undefined,
      });
      setRequests(data);
    } catch (err) {
      setReqError(afterSalesErrorMessage(err));
    } finally {
      setReqLoading(false);
    }
  }, [currentUserId, filterType, filterStatus]);

  const loadMyReviews = useCallback(async () => {
    if (!currentUserId) {
      setMyReviews([]);
      return;
    }
    setRevLoading(true);
    setRevError('');
    try {
      const data = await listReviews({
        ma_nguoi_dung: currentUserId,
        so_sao: revStarFilter ? Number(revStarFilter) : undefined,
      });
      setMyReviews(data);
    } catch (err) {
      setRevError(afterSalesErrorMessage(err));
    } finally {
      setRevLoading(false);
    }
  }, [currentUserId, revStarFilter]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    loadMyReviews();
  }, [loadMyReviews]);

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!currentUserId || !selectedOrderObj) {
      setFormError('Vui lòng chọn đơn hàng hợp lệ để gửi yêu cầu.');
      return;
    }
    if (!lyDo.trim()) {
      setFormError('Vui lòng nhập lý do hoặc mô tả chi tiết yêu cầu của bạn.');
      return;
    }

    const vid = maBienThe !== '' ? Number(maBienThe) : null;
    const newVid = loaiYeuCau === 'EXCHANGE' && maBienTheMoi !== '' ? Number(maBienTheMoi) : null;
    const payload = {
      ma_nguoi_dung: currentUserId,
      ma_don_hang: Number(selectedOrderObj.ma_don_hang),
      loai_yeu_cau: loaiYeuCau,
      ly_do: lyDo.trim(),
      ma_bien_the: vid,
      ma_bien_the_moi: newVid,
    };

    setCreating(true);
    try {
      await createAfterSalesRequest(payload, currentUserId);
      setLyDo('');
      setMaBienTheMoi('');
      setFormSuccess(
        'Yêu cầu hậu mãi của bạn đã được gửi thành công!\nCửa hàng sẽ kiểm tra và phản hồi sớm nhất.'
      );
      showToast('Đã gửi yêu cầu hậu mãi thành công');
      await loadRequests();
    } catch (err) {
      const msg = afterSalesErrorMessage(err);
      setFormError(msg);
      showToast(msg.split('\n')[0], 'error');
    } finally {
      setCreating(false);
    }
  };

  const findOrderMeta = useCallback(
    (oid) => orders.find((o) => Number(o.ma_don_hang) === Number(oid)) || null,
    [orders]
  );

  const findReviewProductMeta = useCallback(
    (rev) => {
      const order = findOrderMeta(rev.ma_don_hang);
      const item = order?.items?.find((it) => Number(it.ma_san_pham) === Number(rev.ma_san_pham));
      if (item) {
        return {
          ten_san_pham: item.ten_san_pham || 'Sản phẩm đã mua',
          kich_co: item.kich_co || '',
          mau_sac: item.mau_sac || '',
          hinh_anh: item.hinh_anh || FALLBACK_PRODUCT_IMAGE,
          ngay_dat: order?.ngay_dat || null,
        };
      }
      // Tìm dự phòng trong các đơn khác nếu có cùng sản phẩm
      for (const o of orders) {
        const match = (o.items || []).find((it) => Number(it.ma_san_pham) === Number(rev.ma_san_pham));
        if (match) {
          return {
            ten_san_pham: match.ten_san_pham || 'Sản phẩm đã mua',
            kich_co: match.kich_co || '',
            mau_sac: match.mau_sac || '',
            hinh_anh: match.hinh_anh || FALLBACK_PRODUCT_IMAGE,
            ngay_dat: o.ngay_dat || null,
          };
        }
      }
      return {
        ten_san_pham: 'Sản phẩm đã mua',
        kich_co: '',
        mau_sac: '',
        hinh_anh: FALLBACK_PRODUCT_IMAGE,
        ngay_dat: order?.ngay_dat || null,
      };
    },
    [findOrderMeta, orders]
  );

  const openEditModal = (req) => {
    setEditingRequest(req);
    setEditForm({
      loai_yeu_cau: req.loai_yeu_cau,
      ma_bien_the: req.ma_bien_the ? String(req.ma_bien_the) : '',
      ma_bien_the_moi: req.ma_bien_the_moi ? String(req.ma_bien_the_moi) : '',
      ly_do: req.ly_do || '',
    });
    setEditError('');
  };

  const handleSaveEditRequest = async (e) => {
    e.preventDefault();
    if (!editingRequest || !currentUserId) return;
    setEditError('');

    if (!editForm.ly_do.trim()) {
      setEditError('Lý do không được để trống.');
      return;
    }

    const vid = editForm.ma_bien_the !== '' ? Number(editForm.ma_bien_the) : null;
    const newVid =
      editForm.loai_yeu_cau === 'EXCHANGE' && editForm.ma_bien_the_moi !== ''
        ? Number(editForm.ma_bien_the_moi)
        : null;
    setSavingEdit(true);
    try {
      await updateAfterSalesRequest(
        editingRequest.ma_yeu_cau,
        {
          loai_yeu_cau: editForm.loai_yeu_cau,
          ma_bien_the: vid,
          ma_bien_the_moi: newVid,
          ly_do: editForm.ly_do.trim(),
        },
        { userId: currentUserId, role: 'CUSTOMER' }
      );
      setEditingRequest(null);
      showToast('Đã cập nhật yêu cầu hậu mãi');
      await loadRequests();
    } catch (err) {
      setEditError(afterSalesErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCancelRequest = (req) => {
    setConfirmAction({
      type: 'cancel_request',
      target: req,
      title: 'Xác nhận hủy yêu cầu hậu mãi',
      description: 'Bạn chắc chắn muốn hủy yêu cầu hậu mãi này? Sau khi hủy, yêu cầu sẽ không được tiếp tục xử lý.',
      confirmLabel: 'Hủy yêu cầu',
      tone: 'warning',
    });
  };

  const handleDeleteRequest = (req) => {
    setConfirmAction({
      type: 'delete_request',
      target: req,
      title: 'Xác nhận xóa yêu cầu hậu mãi',
      description: 'Bạn chắc chắn muốn xóa yêu cầu hậu mãi này khỏi lịch sử? Hành động này không thể hoàn tác.',
      confirmLabel: 'Xóa yêu cầu',
      tone: 'danger',
    });
  };

  const handleSaveEditReview = async (e) => {
    e.preventDefault();
    if (!editingReview || !currentUserId) return;
    setSavingRev(true);
    try {
      await updateReview(
        editingReview.ma_danh_gia,
        { so_sao: editRevStars, noi_dung: editRevContent.trim() || null },
        currentUserId
      );
      setEditingReview(null);
      showToast('Đã cập nhật đánh giá thành công');
      await loadMyReviews();
    } catch (err) {
      showToast(afterSalesErrorMessage(err).split('\n')[0], 'error');
    } finally {
      setSavingRev(false);
    }
  };

  const handleDeleteMyReview = (rev) => {
    setConfirmAction({
      type: 'delete_review',
      target: rev,
      title: 'Xác nhận xóa đánh giá',
      description: 'Bạn chắc chắn muốn xóa đánh giá này? Hành động này không thể hoàn tác.',
      confirmLabel: 'Xóa đánh giá',
      tone: 'danger',
    });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, target } = confirmAction;
    setConfirmLoading(true);
    try {
      if (type === 'cancel_request') {
        setBusyReqId(target.ma_yeu_cau);
        await cancelAfterSalesRequest(target.ma_yeu_cau, { userId: currentUserId, role: 'CUSTOMER' });
        showToast('Đã hủy yêu cầu hậu mãi');
        await loadRequests();
      } else if (type === 'delete_request') {
        setBusyReqId(target.ma_yeu_cau);
        await deleteAfterSalesRequest(target.ma_yeu_cau, { userId: currentUserId, role: 'CUSTOMER' });
        showToast('Đã xóa yêu cầu hậu mãi');
        await loadRequests();
      } else if (type === 'delete_review') {
        setSavingRev(true);
        await deleteReview(target.ma_danh_gia, currentUserId);
        showToast('Đã xóa đánh giá');
        await loadMyReviews();
      }
      setConfirmAction(null);
    } catch (err) {
      showToast(afterSalesErrorMessage(err).split('\n')[0], 'error');
      setConfirmAction(null);
    } finally {
      setBusyReqId(null);
      setSavingRev(false);
      setConfirmLoading(false);
    }
  };

  const editingRequestOrder = editingRequest ? findOrderMeta(editingRequest.ma_don_hang) : null;
  const editingRequestDelivered = editingRequestOrder?.trang_thai_don_hang === 'DELIVERED';
  const editingSelectedItem = useMemo(() => {
    if (!editingRequestOrder?.items?.length) return null;
    if (editForm.ma_bien_the) {
      return (
        editingRequestOrder.items.find(
          (it) => Number(it.ma_bien_the) === Number(editForm.ma_bien_the)
        ) || editingRequestOrder.items[0]
      );
    }
    return editingRequestOrder.items[0];
  }, [editingRequestOrder, editForm.ma_bien_the]);

  return (
    <div className="min-h-screen flex flex-col bg-gray-100">
      <NavBar />

      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex-1 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs sm:text-sm text-gray-500">
              <Link to="/home" className="hover:underline">Trang chủ</Link> /{' '}
              <Link to="/order" className="hover:underline">Đơn hàng của tôi</Link> /{' '}
              <span className="text-gray-900 font-semibold">Hậu mãi & Đổi trả</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
              Hậu mãi, Đổi trả & Đánh giá
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              Gửi yêu cầu đổi size, trả hàng, hỗ trợ đơn hàng và quản lý các đánh giá sản phẩm của bạn.
            </p>
          </div>
          <Link
            to="/order"
            className="px-4 py-2.5 rounded-xl bg-white border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition w-fit"
          >
            ← Đơn hàng của tôi
          </Link>
        </div>

        {/* Chưa đăng nhập */}
        {!loggedIn ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 sm:p-10 text-center space-y-4 shadow-2xs">
            <h2 className="text-xl font-bold text-gray-900">
              Vui lòng đăng nhập để sử dụng mục Hậu mãi & Đổi trả
            </h2>
            <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
              Đăng nhập vào tài khoản mua hàng của bạn để gửi yêu cầu đổi trả, nhận hỗ trợ và quản lý đánh giá.
            </p>
            <Link
              to="/login"
              className="inline-block px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition"
            >
              Đăng nhập ngay
            </Link>
          </div>
        ) : (
          <>
            {/* Tabs */}
            <div className="bg-white rounded-xl shadow-2xs border border-gray-100 flex overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`cursor-pointer flex-1 sm:flex-none px-6 py-3.5 text-sm font-bold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'requests'
                    ? 'border-orange-500 text-orange-500 bg-orange-50/40'
                    : 'border-transparent text-gray-600 hover:text-orange-500'
                }`}
              >
                Yêu cầu hậu mãi
                {requests.length > 0 && (
                  <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-600">
                    {requests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reviews')}
                className={`cursor-pointer flex-1 sm:flex-none px-6 py-3.5 text-sm font-bold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'reviews'
                    ? 'border-orange-500 text-orange-500 bg-orange-50/40'
                    : 'border-transparent text-gray-600 hover:text-orange-500'
                }`}
              >
                Đánh giá của tôi
                {myReviews.length > 0 && (
                  <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-600">
                    {myReviews.length}
                  </span>
                )}
              </button>
            </div>

            {/* ── TAB 1: YÊU CẦU HẬU MÃI ── */}
            {activeTab === 'requests' && (
              <div className="space-y-6">
                {/* Form tạo yêu cầu hậu mãi */}
                <div className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs">
                  <div className="pb-4 border-b border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900">Tạo yêu cầu hậu mãi mới</h2>
                    <div className="text-xs sm:text-sm text-gray-600 mt-1.5 space-y-1 leading-relaxed">
                      <p>
                        • <b className="text-gray-900">Đổi hàng / Đổi size</b> và{' '}
                        <b className="text-gray-900">Trả hàng / Hoàn tiền</b>: áp dụng cho sản phẩm thuộc đơn hàng{' '}
                        <b className="text-emerald-700">đã giao thành công</b>.
                      </p>
                      <p>
                        • <b className="text-gray-900">Hỗ trợ đơn hàng</b>: áp dụng cho{' '}
                        <b className="text-gray-900">mọi đơn hàng</b> đang hoạt động của bạn.
                      </p>
                    </div>
                  </div>

                  {formError && (
                    <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm whitespace-pre-line leading-relaxed">
                      {formError}
                    </div>
                  )}
                  {formSuccess && (
                    <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm whitespace-pre-line leading-relaxed">
                      {formSuccess}
                    </div>
                  )}

                  {loadingOrders && orders.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      Đang tải danh sách đơn hàng của bạn...
                    </p>
                  ) : orders.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <p className="text-sm text-gray-600 leading-relaxed">
                        Bạn chưa có đơn hàng nào để gửi yêu cầu hậu mãi.
                        <br />
                        Hãy đặt mua sản phẩm tại StepStyle để sử dụng dịch vụ đổi trả và hỗ trợ sau bán hàng.
                      </p>
                      <Link
                        to="/products"
                        className="inline-block px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition"
                      >
                        Khám phá sản phẩm
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={handleCreateRequest} className="mt-5 space-y-4">
                      {/* Chọn loại yêu cầu */}
                      <div>
                        <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">
                          Chọn loại yêu cầu *
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {Object.values(REQUEST_TYPES).map((t) => {
                            const active = loaiYeuCau === t.value;
                            return (
                              <button
                                key={t.value}
                                type="button"
                                onClick={() => {
                                  setLoaiYeuCau(t.value);
                                  setFormError('');
                                }}
                                className={`cursor-pointer p-3.5 rounded-xl border text-left transition ${
                                  active
                                    ? 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-300'
                                    : 'border-gray-200 hover:border-orange-300 bg-white'
                                }`}
                              >
                                <p className={`text-sm font-bold ${active ? 'text-orange-600' : 'text-gray-900'}`}>
                                  {t.label}
                                </p>
                                <p className="text-xs text-gray-500 mt-1 leading-relaxed whitespace-pre-line">
                                  {t.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {eligibleOrders.length === 0 ? (
                        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 leading-relaxed">
                          Hiện bạn chưa có đơn hàng nào ở trạng thái <b>Giao thành công</b> để gửi yêu cầu{' '}
                          <b>{REQUEST_TYPES[loaiYeuCau]?.label}</b>.
                          <br />
                          Bạn có thể chọn <b>Hỗ trợ đơn hàng</b> nếu cần giải đáp về các đơn đang xử lý hoặc đang giao.
                        </div>
                      ) : (
                        <>
                          {/* Chọn đơn hàng & sản phẩm trong đơn */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                Chọn đơn hàng *
                              </label>
                              <select
                                value={maDonHang}
                                onChange={(e) => handleSelectOrderChange(e.target.value)}
                                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                                required
                              >
                                {eligibleOrders.map((o) => (
                                  <option key={o.ma_don_hang} value={o.ma_don_hang}>
                                    {formatOrderLabel(o)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                Chọn sản phẩm trong đơn {loaiYeuCau === 'SUPPORT' ? '(không bắt buộc)' : '*'}
                              </label>
                              <select
                                value={maBienThe}
                                onChange={(e) => {
                                  setMaBienThe(e.target.value);
                                  setMaBienTheMoi('');
                                }}
                                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                                required={loaiYeuCau !== 'SUPPORT'}
                              >
                                {loaiYeuCau === 'SUPPORT' && (
                                  <option value="">Áp dụng cho toàn bộ đơn hàng</option>
                                )}
                                {(selectedOrderObj?.items || []).map((it, idx) => (
                                  <option key={it.ma_bien_the || idx} value={it.ma_bien_the || ''}>
                                    {formatItemLabel(it)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Chọn trực quan biến thể / size muốn đổi sang kèm tồn kho thực tế */}
                          {loaiYeuCau === 'EXCHANGE' && (
                            <ExchangeVariantPicker
                              products={catalogProducts}
                              loading={catalogLoading}
                              currentProductId={selectedOrderItem?.ma_san_pham || null}
                              currentVariantId={maBienThe ? Number(maBienThe) : null}
                              value={maBienTheMoi}
                              onChange={setMaBienTheMoi}
                            />
                          )}

                          {/* Lý do */}
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1.5">
                              Lý do / Nội dung yêu cầu *
                            </label>
                            <textarea
                              rows={3}
                              value={lyDo}
                              onChange={(e) => setLyDo(e.target.value)}
                              placeholder={
                                loaiYeuCau === 'EXCHANGE'
                                  ? 'VD: Giày hơi chật mũi, mình muốn đổi từ size 42 sang size 43 cùng màu...'
                                  : loaiYeuCau === 'RETURN'
                                    ? 'VD: Sản phẩm không đúng mô tả / bị lỗi đường may, mình muốn trả hàng hoàn tiền...'
                                    : 'VD: Cho mình hỏi dự kiến khi nào đơn hàng sẽ được giao tới?'
                              }
                              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                              required
                            />
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={creating}
                              className="cursor-pointer px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold shadow-xs transition disabled:opacity-50"
                            >
                              {creating ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu hậu mãi'}
                            </button>
                          </div>
                        </>
                      )}
                    </form>
                  )}
                </div>

                {/* Danh sách yêu cầu hậu mãi */}
                <div className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-gray-900">
                      Lịch sử yêu cầu của bạn ({requests.length})
                    </h2>

                    <div className="flex flex-wrap gap-2">
                      <select
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value)}
                        className="px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                      >
                        <option value="">Tất cả loại yêu cầu</option>
                        <option value="EXCHANGE">Đổi hàng / Đổi size</option>
                        <option value="RETURN">Trả hàng / Hoàn tiền</option>
                        <option value="SUPPORT">Hỗ trợ đơn hàng</option>
                      </select>

                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                      >
                        <option value="">Tất cả trạng thái</option>
                        {Object.values(REQUEST_STATUSES).map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {reqLoading ? (
                    <p className="py-8 text-center text-sm text-gray-500">Đang tải danh sách yêu cầu...</p>
                  ) : reqError ? (
                    <div className="py-6 text-center text-sm text-red-500 space-y-2 whitespace-pre-line">
                      <p>{reqError}</p>
                      <button
                        type="button"
                        onClick={loadRequests}
                        className="cursor-pointer underline font-semibold text-orange-500"
                      >
                        Thử lại
                      </button>
                    </div>
                  ) : requests.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      Bạn chưa có yêu cầu hậu mãi nào phù hợp với bộ lọc hiện tại.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {requests.map((req) => {
                        const typeMeta = REQUEST_TYPES[req.loai_yeu_cau] || {
                          label: req.loai_yeu_cau,
                          badge: 'bg-gray-100 text-gray-700 border-gray-200',
                        };
                        const statusMeta = REQUEST_STATUSES[req.trang_thai] || {
                          label: req.trang_thai,
                          badge: 'bg-gray-100 text-gray-700',
                        };
                        const isPending = req.trang_thai === 'PENDING';
                        const isDeletable = req.trang_thai === 'PENDING' || req.trang_thai === 'CANCELLED';
                        const isBusy = busyReqId === req.ma_yeu_cau;
                        const orderMeta = findOrderMeta(req.ma_don_hang);
                        const matchedItem =
                          orderMeta?.items?.find(
                            (it) => Number(it.ma_bien_the) === Number(req.ma_bien_the)
                          ) || orderMeta?.items?.[0] || null;
                        const targetVar =
                          req.loai_yeu_cau === 'EXCHANGE' && req.ma_bien_the_moi
                            ? variantsById.get(Number(req.ma_bien_the_moi)) || null
                            : null;
                        const isSameProductExchange =
                          targetVar &&
                          matchedItem?.ma_san_pham &&
                          Number(targetVar.ma_san_pham) === Number(matchedItem.ma_san_pham);

                        return (
                          <div
                            key={req.ma_yeu_cau}
                            className="rounded-xl border border-gray-200 p-4 space-y-3 hover:border-orange-200 transition"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${typeMeta.badge}`}
                                >
                                  {typeMeta.label}
                                </span>
                                <span
                                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusMeta.badge}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </div>
                              <span className="text-xs text-gray-400">
                                Gửi lúc {formatDateTimeVN(req.ngay_tao)}
                              </span>
                            </div>

                            {/* Thông tin sản phẩm & ngày đặt đơn */}
                            <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50/80 border border-gray-100">
                              <img
                                src={matchedItem?.hinh_anh || FALLBACK_PRODUCT_IMAGE}
                                alt={matchedItem?.ten_san_pham || 'Sản phẩm trong đơn'}
                                onError={(e) => {
                                  e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                                }}
                                className="w-12 h-12 rounded-lg object-cover bg-gray-100 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-gray-900 truncate">
                                  {req.ma_bien_the && matchedItem
                                    ? matchedItem.ten_san_pham
                                    : matchedItem
                                      ? `${matchedItem.ten_san_pham}${
                                          (orderMeta?.items?.length || 0) > 1
                                            ? ` và ${orderMeta.items.length - 1} sản phẩm khác`
                                            : ''
                                        }`
                                      : 'Đơn hàng đã đặt tại StepStyle'}
                                </p>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {[
                                    req.ma_bien_the && matchedItem?.kich_co
                                      ? `Size ${matchedItem.kich_co}`
                                      : '',
                                    req.ma_bien_the && matchedItem?.mau_sac
                                      ? `Màu ${matchedItem.mau_sac}`
                                      : '',
                                    !req.ma_bien_the ? 'Áp dụng cho toàn bộ đơn hàng' : '',
                                    orderMeta?.ngay_dat
                                      ? `Đặt ngày ${formatDateVN(orderMeta.ngay_dat)}`
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </p>
                              </div>
                            </div>

                            {req.loai_yeu_cau === 'EXCHANGE' && req.ma_bien_the_moi && (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900">
                                <span>
                                  <b>Muốn đổi sang:</b>{' '}
                                  {targetVar ? (
                                    <>
                                      {!isSameProductExchange && targetVar.ten_san_pham
                                        ? `${targetVar.ten_san_pham} — `
                                        : ''}
                                      Size {targetVar.kich_co || 'Tiêu chuẩn'}
                                      {targetVar.mau_sac ? ` · Màu ${targetVar.mau_sac}` : ''}
                                    </>
                                  ) : (
                                    'Đã chọn sản phẩm muốn đổi sang'
                                  )}
                                </span>
                                {isPending && targetVar && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      Number(targetVar.so_luong_kho || 0) > 0
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-rose-100 text-rose-700'
                                    }`}
                                  >
                                    {Number(targetVar.so_luong_kho || 0) > 0
                                      ? `Còn ${Number(targetVar.so_luong_kho)} trong kho`
                                      : 'Tạm hết hàng'}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="text-sm text-gray-800 bg-gray-50 rounded-xl p-3.5 whitespace-pre-line leading-relaxed">
                              <span className="text-xs font-bold text-gray-500 block mb-1">
                                Nội dung yêu cầu của bạn:
                              </span>
                              {req.ly_do}
                            </div>

                            {req.phan_hoi_nhan_vien && (
                              <div className="text-sm text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded-xl p-3.5 whitespace-pre-line leading-relaxed">
                                <span className="text-xs font-bold text-indigo-700 block mb-1">
                                  Phản hồi từ StepStyle:
                                </span>
                                {req.phan_hoi_nhan_vien}
                              </div>
                            )}

                            {(isPending || isDeletable) && (
                              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-gray-100">
                                {isPending && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => openEditModal(req)}
                                      className="cursor-pointer px-3.5 py-1.5 rounded-lg border border-orange-300 text-orange-600 hover:bg-orange-50 text-xs font-bold disabled:opacity-50"
                                    >
                                      Chỉnh sửa
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleCancelRequest(req)}
                                      className="cursor-pointer px-3.5 py-1.5 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-bold disabled:opacity-50"
                                    >
                                      Hủy yêu cầu
                                    </button>
                                  </>
                                )}
                                {isDeletable && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteRequest(req)}
                                    className="cursor-pointer px-3.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold disabled:opacity-50"
                                  >
                                    Xóa
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 2: ĐÁNH GIÁ CỦA TÔI ── */}
            {activeTab === 'reviews' && (
              <div className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">
                      Đánh giá của tôi ({myReviews.length})
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Bạn có thể chỉnh sửa hoặc xóa các đánh giá do chính mình đã gửi.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={revStarFilter}
                      onChange={(e) => setRevStarFilter(e.target.value)}
                      className="px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                    >
                      <option value="">Tất cả số sao</option>
                      <option value="5">5 sao</option>
                      <option value="4">4 sao</option>
                      <option value="3">3 sao</option>
                      <option value="2">2 sao</option>
                      <option value="1">1 sao</option>
                    </select>
                    <Link
                      to="/rating"
                      className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-bold whitespace-nowrap"
                    >
                      + Đánh giá sản phẩm
                    </Link>
                  </div>
                </div>

                {revLoading ? (
                  <p className="py-8 text-center text-sm text-gray-500">Đang tải đánh giá...</p>
                ) : revError ? (
                  <p className="py-6 text-center text-sm text-red-500 whitespace-pre-line">{revError}</p>
                ) : myReviews.length === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-sm text-gray-500">
                      Bạn chưa gửi đánh giá nào cho các sản phẩm đã mua.
                    </p>
                    <Link
                      to="/rating"
                      className="inline-block px-4 py-2 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 text-xs sm:text-sm font-bold hover:bg-orange-100 transition"
                    >
                      Chọn sản phẩm đã mua để đánh giá
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {myReviews.map((rev) => {
                      const prodMeta = findReviewProductMeta(rev);
                      return (
                        <div key={rev.ma_danh_gia} className="py-4 flex flex-col sm:flex-row gap-4">
                          <Link
                            to={`/detail/${rev.ma_san_pham}`}
                            className="shrink-0 w-16 h-16 rounded-xl overflow-hidden bg-gray-100"
                          >
                            <img
                              src={prodMeta.hinh_anh}
                              alt={prodMeta.ten_san_pham}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                              }}
                              className="w-full h-full object-cover"
                            />
                          </Link>

                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  to={`/detail/${rev.ma_san_pham}`}
                                  className="text-sm sm:text-base font-bold text-gray-900 hover:text-orange-600 transition line-clamp-1"
                                >
                                  {prodMeta.ten_san_pham}
                                </Link>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  <StarRating value={rev.so_sao} size={15} />
                                  <span className="text-xs text-gray-400">
                                    {formatDateTimeVN(rev.ngay_tao)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingReview({ ...rev, productName: prodMeta.ten_san_pham });
                                    setEditRevStars(Number(rev.so_sao) || 5);
                                    setEditRevContent(rev.noi_dung || '');
                                  }}
                                  className="cursor-pointer text-xs font-bold text-orange-500 hover:underline"
                                >
                                  Chỉnh sửa
                                </button>
                                <button
                                  type="button"
                                  disabled={savingRev}
                                  onClick={() => handleDeleteMyReview(rev)}
                                  className="cursor-pointer text-xs font-bold text-red-500 hover:underline disabled:opacity-50"
                                >
                                  Xóa
                                </button>
                              </div>
                            </div>

                            <p className="text-sm text-gray-700 whitespace-pre-line leading-relaxed">
                              {rev.noi_dung || (
                                <span className="italic text-gray-400">
                                  Bạn không để lại nhận xét chi tiết.
                                </span>
                              )}
                            </p>
                          </div>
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

      {/* Modal sửa yêu cầu hậu mãi đang Chờ xử lý */}
      {editingRequest && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setEditingRequest(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl max-h-[90vh] overflow-y-auto w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-lg font-bold text-gray-900">Chỉnh sửa yêu cầu hậu mãi</h3>
              {editingRequestOrder && (
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatOrderLabel(editingRequestOrder)}
                </p>
              )}
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs whitespace-pre-line leading-relaxed">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEditRequest} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Loại yêu cầu</label>
                <select
                  value={editForm.loai_yeu_cau}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setEditForm((prev) => ({
                      ...prev,
                      loai_yeu_cau: nextType,
                      ma_bien_the_moi: nextType === 'EXCHANGE' ? prev.ma_bien_the_moi : '',
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                >
                  {editingRequestDelivered && (
                    <>
                      <option value="EXCHANGE">Đổi hàng / Đổi size</option>
                      <option value="RETURN">Trả hàng / Hoàn tiền</option>
                    </>
                  )}
                  <option value="SUPPORT">Hỗ trợ đơn hàng</option>
                </select>
              </div>

              {editingRequestOrder?.items?.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Sản phẩm áp dụng
                  </label>
                  <select
                    value={editForm.ma_bien_the}
                    onChange={(e) => {
                      const nextVar = e.target.value;
                      setEditForm((prev) => ({
                        ...prev,
                        ma_bien_the: nextVar,
                        ma_bien_the_moi:
                          prev.ma_bien_the_moi && nextVar && Number(prev.ma_bien_the_moi) === Number(nextVar)
                            ? ''
                            : prev.ma_bien_the_moi,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                  >
                    {editForm.loai_yeu_cau === 'SUPPORT' && (
                      <option value="">Áp dụng cho toàn bộ đơn hàng</option>
                    )}
                    {editingRequestOrder.items.map((it, idx) => (
                      <option key={it.ma_bien_the || idx} value={it.ma_bien_the || ''}>
                        {formatItemLabel(it)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editForm.loai_yeu_cau === 'EXCHANGE' && (
                <ExchangeVariantPicker
                  compact
                  products={catalogProducts}
                  loading={catalogLoading}
                  currentProductId={editingSelectedItem?.ma_san_pham || null}
                  currentVariantId={editForm.ma_bien_the ? Number(editForm.ma_bien_the) : null}
                  value={editForm.ma_bien_the_moi}
                  onChange={(nextTargetId) =>
                    setEditForm((prev) => ({ ...prev, ma_bien_the_moi: nextTargetId }))
                  }
                />
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Lý do / Nội dung yêu cầu *
                </label>
                <textarea
                  rows={4}
                  value={editForm.ly_do}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, ly_do: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl outline-none focus:border-orange-400"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingRequest(null)}
                  className="cursor-pointer px-4 py-2 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="cursor-pointer px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold disabled:opacity-50"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal sửa đánh giá của tôi */}
      {editingReview && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setEditingReview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-lg font-bold text-gray-900">Chỉnh sửa đánh giá</h3>
              {editingReview.productName && (
                <p className="text-xs text-gray-500 mt-0.5">{editingReview.productName}</p>
              )}
            </div>
            <form onSubmit={handleSaveEditReview} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Mức độ hài lòng
                </label>
                <StarRating
                  value={editRevStars}
                  interactive
                  onChange={setEditRevStars}
                  size={28}
                  showLabel
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Nhận xét chi tiết
                </label>
                <textarea
                  rows={4}
                  value={editRevContent}
                  onChange={(e) => setEditRevContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl outline-none focus:border-orange-400"
                  placeholder="Chia sẻ trải nghiệm của bạn về sản phẩm..."
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingReview(null)}
                  className="cursor-pointer px-4 py-2 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingRev}
                  className="cursor-pointer px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold disabled:opacity-50"
                >
                  {savingRev ? 'Đang lưu...' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title}
        description={confirmAction?.description}
        confirmLabel={confirmAction?.confirmLabel}
        tone={confirmAction?.tone}
        loading={confirmLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      <Footer />
    </div>
  );
}

export default AfterSales;
