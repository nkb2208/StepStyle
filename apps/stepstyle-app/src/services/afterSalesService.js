import axios from 'axios';

export const AFTER_SALES_API_URL = (
  import.meta.env.VITE_AFTER_SALES_API_URL || 'http://localhost:8005/api/v1'
).replace(/\/+$/, '');

const afterSalesClient = axios.create({
  baseURL: AFTER_SALES_API_URL,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

const CONTEXT_STORAGE_KEY = 'stepstyle_after_sales_context';

const getCurrentAuthKey = () => {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return 'guest';
    const parsed = JSON.parse(raw);
    return String(parsed?.id || parsed?.email || 'guest');
  } catch {
    return 'guest';
  }
};

/**
 * Lưu tạm ngữ cảnh (ma_nguoi_dung và danh sách đơn rút gọn từ trang Order)
 * theo từng tài khoản đang đăng nhập để các màn hình Rating / After-Sales
 * không cần gọi sang các microservice khác khi người dùng reload trang.
 */
export const saveAfterSalesContext = ({ userId, orders } = {}) => {
  try {
    const authKey = getCurrentAuthKey();
    const prev = readAfterSalesContext();
    const nextUserId =
      userId !== undefined && userId !== null && Number(userId) > 0
        ? Number(userId)
        : prev.userId;
    const nextOrders = Array.isArray(orders)
      ? orders.map((o) => ({
          ma_don_hang: Number(o.ma_don_hang),
          ma_nguoi_dung: Number(o.ma_nguoi_dung || nextUserId || 0) || null,
          trang_thai_don_hang: o.trang_thai_don_hang || '',
          ngay_dat: o.ngay_dat || null,
          tong_thanh_toan: o.tong_thanh_toan ?? null,
          items: Array.isArray(o.items)
            ? o.items.map((it) => ({
                ma_chi_tiet: it.ma_chi_tiet ?? null,
                ma_san_pham: it.ma_san_pham ? Number(it.ma_san_pham) : null,
                ma_bien_the: it.ma_bien_the ? Number(it.ma_bien_the) : null,
                ten_san_pham: it.ten_san_pham || '',
                kich_co: it.kich_co ?? '',
                mau_sac: it.mau_sac ?? '',
                so_luong: it.so_luong ?? 1,
                don_gia: it.don_gia ?? 0,
                hinh_anh: it.hinh_anh || '',
              }))
            : [],
        }))
      : prev.orders;

    sessionStorage.setItem(
      CONTEXT_STORAGE_KEY,
      JSON.stringify({
        authKey,
        userId: nextUserId || null,
        orders: nextOrders || [],
      })
    );
  } catch {
    // Ignore storage quota or private mode issues
  }
};

export const readAfterSalesContext = () => {
  try {
    const raw = sessionStorage.getItem(CONTEXT_STORAGE_KEY);
    if (!raw) return { userId: null, orders: [] };
    const parsed = JSON.parse(raw);
    if (parsed?.authKey !== getCurrentAuthKey()) {
      return { userId: null, orders: [] };
    }
    return {
      userId: parsed?.userId ? Number(parsed.userId) : null,
      orders: Array.isArray(parsed?.orders) ? parsed.orders : [],
    };
  } catch {
    return { userId: null, orders: [] };
  }
};

export const clearAfterSalesContext = () => {
  try {
    sessionStorage.removeItem(CONTEXT_STORAGE_KEY);
  } catch {
    // Ignore
  }
};

export const getCurrentUserDisplayName = () => {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return 'Bạn';
    const parsed = JSON.parse(raw);
    return (
      parsed?.name?.trim() ||
      parsed?.ho_ten?.trim() ||
      parsed?.email?.split('@')[0] ||
      'Bạn'
    );
  } catch {
    return 'Bạn';
  }
};

export const formatDateVN = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

// ── Metadata chuẩn khớp 100% schema bảng `danhgia` và `yeucauhaumai` ────────

export const STAR_LABELS = {
  1: 'Rất tệ',
  2: 'Không hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Tuyệt vời',
};

export const REQUEST_TYPES = {
  EXCHANGE: {
    value: 'EXCHANGE',
    label: 'Đổi hàng / Đổi size',
    shortLabel: 'Đổi hàng',
    description: 'Đổi size hoặc đổi sang mẫu/màu khác.\nÁp dụng cho đơn hàng đã giao thành công.',
    requireDelivered: true,
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  RETURN: {
    value: 'RETURN',
    label: 'Trả hàng / Hoàn tiền',
    shortLabel: 'Trả hàng',
    description: 'Gửi yêu cầu trả sản phẩm và hoàn tiền.\nÁp dụng cho đơn hàng đã giao thành công.',
    requireDelivered: true,
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  SUPPORT: {
    value: 'SUPPORT',
    label: 'Hỗ trợ đơn hàng',
    shortLabel: 'Hỗ trợ',
    description: 'Hỏi đáp tiến độ giao hàng hoặc cần tư vấn.\nÁp dụng cho mọi đơn hàng của bạn.',
    requireDelivered: false,
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

export const REQUEST_STATUSES = {
  PENDING: {
    value: 'PENDING',
    label: 'Chờ xử lý',
    badge: 'bg-amber-100 text-amber-700',
    card: 'bg-amber-50 text-amber-700',
  },
  APPROVED: {
    value: 'APPROVED',
    label: 'Đã duyệt',
    badge: 'bg-blue-100 text-blue-700',
    card: 'bg-blue-50 text-blue-700',
  },
  COMPLETED: {
    value: 'COMPLETED',
    label: 'Hoàn tất',
    badge: 'bg-emerald-100 text-emerald-700',
    card: 'bg-emerald-50 text-emerald-700',
  },
  REJECTED: {
    value: 'REJECTED',
    label: 'Từ chối',
    badge: 'bg-red-100 text-red-700',
    card: 'bg-red-50 text-red-700',
  },
  CANCELLED: {
    value: 'CANCELLED',
    label: 'Đã hủy',
    badge: 'bg-gray-200 text-gray-600',
    card: 'bg-slate-100 text-slate-600',
  },
};

// State machine chuẩn theo VALID_REQUEST_TRANSITIONS của after-sales-service
export const ADMIN_NEXT_STATUSES = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['COMPLETED', 'REJECTED'],
  REJECTED: [],
  COMPLETED: [],
  CANCELLED: [],
};

const buildActorHeaders = ({ userId, role } = {}) => {
  const headers = {};
  if (userId !== undefined && userId !== null && String(userId).trim() !== '') {
    headers['X-User-Id'] = String(userId);
  }
  if (role) {
    headers['X-User-Role'] = String(role).toUpperCase();
  }
  return headers;
};

const cleanParams = (params = {}) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

const FRIENDLY_ERROR_BY_CODE = {
  REVIEW_ALREADY_EXISTS:
    'Bạn đã đánh giá sản phẩm này trong đơn hàng trước đó.\nBạn có thể chỉnh sửa lại đánh giá hiện có.',
  DUPLICATE_PENDING_REQUEST:
    'Bạn đã gửi một yêu cầu cùng loại đang chờ xử lý cho sản phẩm này.\nVui lòng theo dõi hoặc chỉnh sửa yêu cầu hiện tại.',
  ORDER_NOT_DELIVERED:
    'Đơn hàng chưa hoàn tất giao hàng.\nChỉ những đơn hàng ở trạng thái Giao thành công mới đủ điều kiện thực hiện thao tác này.',
  NOT_ORDER_OWNER: 'Bạn không có quyền thực hiện thao tác trên đơn hàng này.',
  PRODUCT_NOT_IN_ORDER: 'Sản phẩm được chọn không nằm trong đơn hàng này.',
  VARIANT_NOT_IN_ORDER: 'Sản phẩm được chọn không khớp với đơn hàng này.',
  ORDER_NOT_FOUND: 'Không tìm thấy thông tin đơn hàng tương ứng.',
  ORDER_SERVICE_UNAVAILABLE:
    'Hệ thống đang tạm bận khi xác minh đơn hàng.\nVui lòng thử lại sau ít phút.',
  REQUEST_NOT_EDITABLE: 'Chỉ có thể chỉnh sửa yêu cầu khi đang ở trạng thái Chờ xử lý.',
  REQUEST_NOT_CANCELLABLE: 'Chỉ có thể hủy yêu cầu khi đang ở trạng thái Chờ xử lý.',
  REQUEST_NOT_DELETABLE: 'Không thể xóa yêu cầu đã được cửa hàng tiếp nhận xử lý.',
  INVALID_REFERENCE: 'Thông tin sản phẩm được chọn không hợp lệ. Vui lòng kiểm tra lại.',
};

const humanizeTechnicalText = (text) => {
  if (!text) return '';
  return String(text)
    .replace(/\bDELIVERED\b/g, 'Giao thành công')
    .replace(/\bPENDING\b/g, 'Chờ xử lý')
    .replace(/\bPROCESSING\b/g, 'Đang xử lý')
    .replace(/\bSHIPPED\b/g, 'Đang giao hàng')
    .replace(/\bAPPROVED\b/g, 'Đã duyệt')
    .replace(/\bREJECTED\b/g, 'Từ chối')
    .replace(/\bCOMPLETED\b/g, 'Hoàn tất')
    .replace(/\bCANCELLED\b/g, 'Đã hủy')
    .replace(/\bEXCHANGE\b/g, 'Đổi hàng / Đổi size')
    .replace(/\bRETURN\b/g, 'Trả hàng / Hoàn tiền')
    .replace(/\bSUPPORT\b/g, 'Hỗ trợ đơn hàng');
};

export const afterSalesErrorMessage = (err) => {
  const data = err?.response?.data;
  if (data && typeof data === 'object' && data.code && FRIENDLY_ERROR_BY_CODE[data.code]) {
    return FRIENDLY_ERROR_BY_CODE[data.code];
  }
  if (typeof data === 'string' && data.trim()) {
    return humanizeTechnicalText(data);
  }
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return humanizeTechnicalText(data.detail);
    }
    if (typeof data.message === 'string' && data.message.trim()) {
      return humanizeTechnicalText(data.message);
    }
    const fieldMessages = [];
    for (const [field, value] of Object.entries(data)) {
      if (field === 'code') continue;
      if (Array.isArray(value) && value.length > 0) {
        fieldMessages.push(humanizeTechnicalText(value.join(', ')));
      } else if (typeof value === 'string' && value.trim()) {
        fieldMessages.push(humanizeTechnicalText(value));
      }
    }
    if (fieldMessages.length > 0) {
      return fieldMessages.join('\n');
    }
  }
  if (err?.message === 'Network Error') {
    return 'Không thể kết nối đến hệ thống lúc này.\nVui lòng kiểm tra kết nối mạng và thử lại sau ít phút.';
  }
  return humanizeTechnicalText(err?.message) || 'Đã có lỗi xảy ra. Vui lòng thử lại sau.';
};

export const formatDateTimeVN = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

// ── 1. Feedback / Đánh giá sản phẩm (/api/v1/reviews) ──────────────────────

export const listReviews = async (params = {}) => {
  const response = await afterSalesClient.get('/reviews', {
    params: cleanParams(params),
  });
  return Array.isArray(response.data) ? response.data : [];
};

export const getProductReviewSummary = async (maSanPham) => {
  const response = await afterSalesClient.get('/reviews/summary', {
    params: { ma_san_pham: Number(maSanPham) },
  });
  return response.data;
};

export const getReviewById = async (reviewId) => {
  const response = await afterSalesClient.get(`/reviews/${reviewId}`);
  return response.data;
};

export const createReview = async (payload, userId) => {
  const actorId = userId ?? payload?.ma_nguoi_dung;
  const response = await afterSalesClient.post('/reviews', payload, {
    headers: buildActorHeaders({ userId: actorId }),
  });
  return response.data;
};

export const updateReview = async (reviewId, payload, userId) => {
  const response = await afterSalesClient.put(`/reviews/${reviewId}`, payload, {
    headers: buildActorHeaders({ userId }),
  });
  return response.data;
};

export const deleteReview = async (reviewId, userId) => {
  await afterSalesClient.delete(`/reviews/${reviewId}`, {
    headers: buildActorHeaders({ userId }),
  });
};

// ── 2. After-Sales / Yêu cầu hậu mãi (/api/v1/requests) ────────────────────

export const listAfterSalesRequests = async (params = {}) => {
  const response = await afterSalesClient.get('/requests', {
    params: cleanParams(params),
  });
  return Array.isArray(response.data) ? response.data : [];
};

export const getAfterSalesRequestById = async (requestId) => {
  const response = await afterSalesClient.get(`/requests/${requestId}`);
  return response.data;
};

export const createAfterSalesRequest = async (payload, userId) => {
  const actorId = userId ?? payload?.ma_nguoi_dung;
  const response = await afterSalesClient.post('/requests', payload, {
    headers: buildActorHeaders({ userId: actorId }),
  });
  return response.data;
};

export const updateAfterSalesRequest = async (requestId, payload, actor = {}) => {
  const response = await afterSalesClient.put(`/requests/${requestId}`, payload, {
    headers: buildActorHeaders(actor),
  });
  return response.data;
};

export const cancelAfterSalesRequest = async (requestId, actor = {}) => {
  const response = await afterSalesClient.post(`/requests/${requestId}/cancel`, null, {
    headers: buildActorHeaders(actor),
  });
  return response.data;
};

export const processAfterSalesRequest = async (requestId, payload) => {
  const response = await afterSalesClient.put(`/requests/${requestId}/process`, payload, {
    headers: buildActorHeaders({ role: 'ADMIN' }),
  });
  return response.data;
};

export const deleteAfterSalesRequest = async (requestId, actor = {}) => {
  await afterSalesClient.delete(`/requests/${requestId}`, {
    headers: buildActorHeaders(actor),
  });
};

export default {
  AFTER_SALES_API_URL,
  STAR_LABELS,
  REQUEST_TYPES,
  REQUEST_STATUSES,
  ADMIN_NEXT_STATUSES,
  getCurrentUserDisplayName,
  formatDateVN,
  saveAfterSalesContext,
  readAfterSalesContext,
  clearAfterSalesContext,
  afterSalesErrorMessage,
  formatDateTimeVN,
  listReviews,
  getProductReviewSummary,
  getReviewById,
  createReview,
  updateReview,
  deleteReview,
  listAfterSalesRequests,
  getAfterSalesRequestById,
  createAfterSalesRequest,
  updateAfterSalesRequest,
  cancelAfterSalesRequest,
  processAfterSalesRequest,
  deleteAfterSalesRequest,
};
