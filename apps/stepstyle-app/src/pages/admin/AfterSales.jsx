import { useCallback, useEffect, useMemo, useState } from 'react';
import StarRating from '../../components/aftersales/StarRating';
import ConfirmModal from '../../components/aftersales/ConfirmModal';
import { getPublicProducts } from '../../services/storefrontProductService';
import {
  ADMIN_NEXT_STATUSES,
  REQUEST_STATUSES,
  REQUEST_TYPES,
  afterSalesErrorMessage,
  cancelAfterSalesRequest,
  deleteAfterSalesRequest,
  formatDateTimeVN,
  getProductReviewSummary,
  listAfterSalesRequests,
  listReviews,
  processAfterSalesRequest,
} from '../../services/afterSalesService';

const STATUS_KEYS = ['PENDING', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'];

const PROCESS_LABELS = {
  APPROVED: { label: 'Duyệt yêu cầu', btn: 'bg-indigo-600 hover:bg-indigo-700 text-white' },
  COMPLETED: { label: 'Đánh dấu hoàn tất', btn: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
  REJECTED: { label: 'Từ chối yêu cầu', btn: 'bg-rose-600 hover:bg-rose-700 text-white' },
};

const inputCls =
  'w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-indigo-500 bg-white';

export default function AdminAfterSales() {
  const [section, setSection] = useState('requests'); // 'requests' | 'reviews'

  // ── Requests state ──
  const [allRequests, setAllRequests] = useState([]);
  const [requests, setRequests] = useState([]);
  const [reqLoading, setReqLoading] = useState(true);
  const [reqError, setReqError] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('');
  const [reqTypeFilter, setReqTypeFilter] = useState('');
  const [reqOrderFilter, setReqOrderFilter] = useState('');
  const [reqUserFilter, setReqUserFilter] = useState('');

  // Modal xử lý yêu cầu
  const [selectedReq, setSelectedReq] = useState(null);
  const [nextStatus, setNextStatus] = useState('');
  const [adminReply, setAdminReply] = useState('');
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [adminConfirmAction, setAdminConfirmAction] = useState(null);
  const [catalogProducts, setCatalogProducts] = useState([]);

  useEffect(() => {
    let active = true;
    getPublicProducts()
      .then((list) => {
        if (active && Array.isArray(list)) setCatalogProducts(list);
      })
      .catch(() => {});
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
            ten_san_pham: p.ten_san_pham || '',
          });
        }
      }
    }
    return map;
  }, [catalogProducts]);

  const describeVariant = useCallback(
    (variantId) => {
      if (!variantId) return null;
      const v = variantsById.get(Number(variantId));
      if (!v) return null;
      const attrs = [
        v.kich_co ? `Size ${v.kich_co}` : '',
        v.mau_sac ? v.mau_sac : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        label: attrs || `Biến thể #${variantId}`,
        productName: v.ten_san_pham,
        stock: Math.max(0, Number(v.so_luong_kho || 0)),
      };
    },
    [variantsById]
  );

  // ── Reviews state (Read-only per DEC-13) ──
  const [reviews, setReviews] = useState([]);
  const [revLoading, setRevLoading] = useState(false);
  const [revError, setRevError] = useState('');
  const [revProductFilter, setRevProductFilter] = useState('');
  const [revOrderFilter, setRevOrderFilter] = useState('');
  const [revUserFilter, setRevUserFilter] = useState('');
  const [revStarFilter, setRevStarFilter] = useState('');
  const [productSummary, setProductSummary] = useState(null);

  const loadAllRequestStats = useCallback(async () => {
    try {
      const data = await listAfterSalesRequests();
      setAllRequests(data);
    } catch {
      // Giữ nguyên số liệu cũ nếu tải thống kê lỗi
    }
  }, []);

  const loadRequests = useCallback(async () => {
    setReqLoading(true);
    setReqError('');
    try {
      const data = await listAfterSalesRequests({
        trang_thai: reqStatusFilter || undefined,
        loai_yeu_cau: reqTypeFilter || undefined,
        ma_don_hang: reqOrderFilter.trim() || undefined,
        ma_nguoi_dung: reqUserFilter.trim() || undefined,
      });
      setRequests(data);
    } catch (err) {
      setReqError(afterSalesErrorMessage(err));
    } finally {
      setReqLoading(false);
    }
  }, [reqStatusFilter, reqTypeFilter, reqOrderFilter, reqUserFilter]);

  const loadReviews = useCallback(async () => {
    setRevLoading(true);
    setRevError('');
    try {
      const pid = revProductFilter.trim();
      const [listData, sumData] = await Promise.all([
        listReviews({
          ma_san_pham: pid || undefined,
          ma_don_hang: revOrderFilter.trim() || undefined,
          ma_nguoi_dung: revUserFilter.trim() || undefined,
          so_sao: revStarFilter || undefined,
        }),
        pid && Number(pid) > 0
          ? getProductReviewSummary(Number(pid)).catch(() => null)
          : Promise.resolve(null),
      ]);
      setReviews(listData);
      setProductSummary(sumData);
    } catch (err) {
      setRevError(afterSalesErrorMessage(err));
    } finally {
      setRevLoading(false);
    }
  }, [revProductFilter, revOrderFilter, revUserFilter, revStarFilter]);

  useEffect(() => {
    loadAllRequestStats();
  }, [loadAllRequestStats]);

  useEffect(() => {
    if (section === 'requests') {
      loadRequests();
    } else {
      loadReviews();
    }
  }, [section, loadRequests, loadReviews]);

  const statusCounts = useMemo(() => {
    const counts = { PENDING: 0, APPROVED: 0, COMPLETED: 0, REJECTED: 0, CANCELLED: 0 };
    for (const r of allRequests) {
      if (counts[r.trang_thai] !== undefined) {
        counts[r.trang_thai] += 1;
      }
    }
    return counts;
  }, [allRequests]);

  const openProcessModal = (req) => {
    const allowed = ADMIN_NEXT_STATUSES[req.trang_thai] || [];
    setSelectedReq(req);
    setNextStatus(allowed[0] || '');
    setAdminReply(req.phan_hoi_nhan_vien || '');
    setModalError('');
  };

  const refreshRequests = async () => {
    await Promise.all([loadRequests(), loadAllRequestStats()]);
  };

  const handleProcessSubmit = async (e) => {
    e.preventDefault();
    if (!selectedReq || !nextStatus) return;
    setSaving(true);
    setModalError('');
    try {
      const updated = await processAfterSalesRequest(selectedReq.ma_yeu_cau, {
        trang_thai: nextStatus,
        phan_hoi_nhan_vien: adminReply.trim() || null,
      });
      setSelectedReq(updated);
      const nextAllowed = ADMIN_NEXT_STATUSES[updated.trang_thai] || [];
      setNextStatus(nextAllowed[0] || '');
      await refreshRequests();
    } catch (err) {
      setModalError(afterSalesErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAdminCancel = () => {
    if (!selectedReq) return;
    setAdminConfirmAction('cancel');
  };

  const handleAdminDelete = () => {
    if (!selectedReq) return;
    setAdminConfirmAction('delete');
  };

  const executeAdminConfirmAction = async () => {
    if (!selectedReq || !adminConfirmAction) return;
    setSaving(true);
    setModalError('');
    try {
      if (adminConfirmAction === 'cancel') {
        const updated = await cancelAfterSalesRequest(selectedReq.ma_yeu_cau, { role: 'ADMIN' });
        setSelectedReq(updated);
        setNextStatus('');
      } else if (adminConfirmAction === 'delete') {
        await deleteAfterSalesRequest(selectedReq.ma_yeu_cau, { role: 'ADMIN' });
        setSelectedReq(null);
      }
      await refreshRequests();
    } catch (err) {
      setModalError(afterSalesErrorMessage(err));
    } finally {
      setSaving(false);
      setAdminConfirmAction(null);
    }
  };

  const allowedTransitions = selectedReq ? ADMIN_NEXT_STATUSES[selectedReq.trang_thai] || [] : [];

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white p-1 rounded-2xl border border-slate-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setSection('requests')}
            className={`cursor-pointer px-4 py-2 rounded-xl text-sm font-semibold transition ${
              section === 'requests'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Yêu cầu hậu mãi ({allRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('reviews')}
            className={`cursor-pointer px-4 py-2 rounded-xl text-sm font-semibold transition ${
              section === 'reviews'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đánh giá sản phẩm
          </button>
        </div>

        <button
          type="button"
          onClick={() => (section === 'requests' ? refreshRequests() : loadReviews())}
          className="cursor-pointer px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
        >
          Làm mới dữ liệu
        </button>
      </div>

      {/* ── SECTION 1: QUẢN LÝ YÊU CẦU HẬU MÃI (yeucauhaumai) ── */}
      {section === 'requests' && (
        <div className="space-y-6">
          {/* KPI cards bấm để lọc */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {STATUS_KEYS.map((key) => {
              const meta = REQUEST_STATUSES[key];
              const active = reqStatusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setReqStatusFilter(active ? '' : key)}
                  className={`cursor-pointer ${meta.card} rounded-2xl p-4 text-center font-bold transition ring-2 ${
                    active ? 'ring-indigo-500' : 'ring-transparent'
                  }`}
                >
                  <p className="text-2xl sm:text-3xl">{statusCounts[key] ?? 0}</p>
                  <p className="text-xs mt-1">{meta.label}</p>
                </button>
              );
            })}
          </div>

          {/* Bộ lọc + Bảng yêu cầu */}
          <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <h3 className="font-bold text-slate-900 text-lg">
                {requests.length} yêu cầu hậu mãi
                {reqStatusFilter ? ` · ${REQUEST_STATUSES[reqStatusFilter]?.label}` : ''}
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <select
                  value={reqTypeFilter}
                  onChange={(e) => setReqTypeFilter(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Tất cả loại</option>
                  <option value="EXCHANGE">Đổi hàng / Đổi size</option>
                  <option value="RETURN">Trả hàng / Hoàn tiền</option>
                  <option value="SUPPORT">Hỗ trợ đơn hàng</option>
                </select>

                <select
                  value={reqStatusFilter}
                  onChange={(e) => setReqStatusFilter(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Tất cả trạng thái</option>
                  {STATUS_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {REQUEST_STATUSES[k].label}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="1"
                  value={reqOrderFilter}
                  onChange={(e) => setReqOrderFilter(e.target.value)}
                  placeholder="Lọc mã đơn..."
                  className={inputCls}
                />

                <input
                  type="number"
                  min="1"
                  value={reqUserFilter}
                  onChange={(e) => setReqUserFilter(e.target.value)}
                  placeholder="Lọc mã user..."
                  className={inputCls}
                />
              </div>
            </div>

            {reqLoading ? (
              <div className="py-10 text-center text-slate-500 animate-pulse">
                Đang tải danh sách yêu cầu hậu mãi...
              </div>
            ) : reqError ? (
              <div className="py-10 text-center text-rose-600 text-sm">
                {reqError}{' '}
                <button type="button" onClick={refreshRequests} className="underline font-bold cursor-pointer">
                  Thử lại
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      {[
                        'Mã YC',
                        'Loại',
                        'Đơn hàng',
                        'Khách hàng',
                        'Biến thể',
                        'Lý do & Phản hồi',
                        'Trạng thái',
                        'Ngày tạo',
                        'Thao tác',
                      ].map((h) => (
                        <th
                          key={h}
                          className="text-left py-3 px-3 text-slate-500 font-semibold whitespace-nowrap text-xs uppercase"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {requests.length === 0 ? (
                      <tr>
                        <td colSpan="9" className="text-center py-8 text-slate-400">
                          Không có yêu cầu hậu mãi nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      requests.map((req) => {
                        const typeMeta = REQUEST_TYPES[req.loai_yeu_cau] || {
                          shortLabel: req.loai_yeu_cau,
                          badge: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        const statusMeta = REQUEST_STATUSES[req.trang_thai] || {
                          label: req.trang_thai,
                          badge: 'bg-slate-100 text-slate-700',
                        };
                        const canProcess = (ADMIN_NEXT_STATUSES[req.trang_thai] || []).length > 0;

                        return (
                          <tr
                            key={req.ma_yeu_cau}
                            onClick={() => openProcessModal(req)}
                            className="hover:bg-slate-50/80 cursor-pointer align-top"
                          >
                            <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                              #{req.ma_yeu_cau}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${typeMeta.badge}`}
                              >
                                {typeMeta.shortLabel}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">
                              ORDER-{req.ma_don_hang}
                            </td>
                            <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                              User #{req.ma_nguoi_dung}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                              {(() => {
                                const srcMeta = describeVariant(req.ma_bien_the);
                                const dstMeta = describeVariant(req.ma_bien_the_moi);
                                return (
                                  <div className="space-y-0.5">
                                    <div>
                                      {req.ma_bien_the ? (
                                        srcMeta ? (
                                          <span>
                                            #{req.ma_bien_the}{' '}
                                            <span className="text-slate-500">({srcMeta.label})</span>
                                          </span>
                                        ) : (
                                          `#${req.ma_bien_the}`
                                        )
                                      ) : (
                                        '—'
                                      )}
                                    </div>
                                    {req.ma_bien_the_moi ? (
                                      <div className="flex items-center gap-1.5 text-indigo-600 font-bold">
                                        <span>
                                          → #{req.ma_bien_the_moi}
                                          {dstMeta ? ` (${dstMeta.label})` : ''}
                                        </span>
                                        {dstMeta && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                              dstMeta.stock > 0
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : 'bg-rose-100 text-rose-700'
                                            }`}
                                          >
                                            {dstMeta.stock > 0 ? `Kho: ${dstMeta.stock}` : 'Hết hàng'}
                                          </span>
                                        )}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-3 max-w-xs">
                              <p className="text-slate-800 line-clamp-2">{req.ly_do}</p>
                              {req.phan_hoi_nhan_vien && (
                                <p className="text-xs text-indigo-600 mt-1 line-clamp-1">
                                  Phản hồi: {req.phan_hoi_nhan_vien}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusMeta.badge}`}
                              >
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                              {formatDateTimeVN(req.ngay_tao)}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openProcessModal(req);
                                }}
                                className={`cursor-pointer px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                                  canProcess
                                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                    : 'border border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {canProcess ? 'Xử lý' : 'Chi tiết'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── SECTION 2: DANH SÁCH ĐÁNH GIÁ SẢN PHẨM (danhgia — Read-only theo DEC-13) ── */}
      {section === 'reviews' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-800 leading-relaxed">
            <b>Chính sách dữ liệu đánh giá:</b> Mọi đánh giá đều đã được xác minh mua hàng thành công và hiển thị công khai ngay lập tức.
            <br />
            Chỉ chính chủ khách hàng tạo đánh giá mới có quyền chỉnh sửa hoặc xóa để đảm bảo tính khách quan.
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <h3 className="font-bold text-slate-900 text-lg">
                {reviews.length} đánh giá sản phẩm
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input
                  type="number"
                  min="1"
                  value={revProductFilter}
                  onChange={(e) => setRevProductFilter(e.target.value)}
                  placeholder="Lọc mã sản phẩm..."
                  className={inputCls}
                />
                <input
                  type="number"
                  min="1"
                  value={revOrderFilter}
                  onChange={(e) => setRevOrderFilter(e.target.value)}
                  placeholder="Lọc mã đơn hàng..."
                  className={inputCls}
                />
                <input
                  type="number"
                  min="1"
                  value={revUserFilter}
                  onChange={(e) => setRevUserFilter(e.target.value)}
                  placeholder="Lọc mã khách hàng..."
                  className={inputCls}
                />
                <select
                  value={revStarFilter}
                  onChange={(e) => setRevStarFilter(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Tất cả số sao</option>
                  <option value="5">5 sao</option>
                  <option value="4">4 sao</option>
                  <option value="3">3 sao</option>
                  <option value="2">2 sao</option>
                  <option value="1">1 sao</option>
                </select>
              </div>
            </div>

            {/* Thống kê nhanh khi lọc theo ma_san_pham */}
            {productSummary && (
              <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/70 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-3xl font-extrabold text-amber-600">
                    {Number(productSummary.avg_rating || 0).toFixed(1)}
                  </span>
                  <div>
                    <StarRating value={productSummary.avg_rating} size={18} />
                    <p className="text-xs text-slate-600 mt-0.5">
                      Sản phẩm #{productSummary.ma_san_pham} · {productSummary.review_count} đánh giá
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {[5, 4, 3, 2, 1].map((s) => (
                    <span
                      key={s}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 font-semibold text-slate-700"
                    >
                      {s}★: {productSummary.rating_breakdown?.[String(s)] || 0}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {revLoading ? (
              <div className="py-10 text-center text-slate-500 animate-pulse">
                Đang tải danh sách đánh giá...
              </div>
            ) : revError ? (
              <div className="py-10 text-center text-rose-600 text-sm">
                {revError}{' '}
                <button type="button" onClick={loadReviews} className="underline font-bold cursor-pointer">
                  Thử lại
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      {['Mã ĐG', 'Sản phẩm', 'Đơn hàng', 'Khách hàng', 'Số sao', 'Nội dung', 'Ngày tạo'].map(
                        (h) => (
                          <th
                            key={h}
                            className="text-left py-3 px-3 text-slate-500 font-semibold whitespace-nowrap text-xs uppercase"
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reviews.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="text-center py-8 text-slate-400">
                          Không có đánh giá nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      reviews.map((rev) => (
                        <tr key={rev.ma_danh_gia} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                            #{rev.ma_danh_gia}
                          </td>
                          <td className="py-3 px-3 font-semibold text-indigo-600 whitespace-nowrap">
                            SP #{rev.ma_san_pham}
                          </td>
                          <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                            ORDER-{rev.ma_don_hang}
                          </td>
                          <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                            User #{rev.ma_nguoi_dung}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <StarRating value={rev.so_sao} size={14} />
                              <span className="text-xs font-bold text-slate-700">{rev.so_sao}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 max-w-md text-slate-700 whitespace-pre-line">
                            {rev.noi_dung || <span className="italic text-slate-400">Không có nhận xét</span>}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                            {formatDateTimeVN(rev.ngay_tao)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL XỬ LÝ / CHI TIẾT YÊU CẦU HẬU MÃI ── */}
      {selectedReq && (
        <div
          className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedReq(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  Yêu cầu hậu mãi #{selectedReq.ma_yeu_cau}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tạo lúc {formatDateTimeVN(selectedReq.ngay_tao)} · Cập nhật {formatDateTimeVN(selectedReq.ngay_cap_nhat)}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  REQUEST_STATUSES[selectedReq.trang_thai]?.badge || 'bg-slate-100 text-slate-700'
                }`}
              >
                {REQUEST_STATUSES[selectedReq.trang_thai]?.label || selectedReq.trang_thai}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 rounded-xl p-4">
              <div>
                <span className="text-xs text-slate-400 block">Loại yêu cầu</span>
                <span className="font-bold text-slate-900">
                  {REQUEST_TYPES[selectedReq.loai_yeu_cau]?.label || selectedReq.loai_yeu_cau}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Đơn hàng</span>
                <span className="font-bold text-slate-900">ORDER-{selectedReq.ma_don_hang}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Khách hàng</span>
                <span className="font-semibold text-slate-800">User #{selectedReq.ma_nguoi_dung}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Biến thể</span>
                {(() => {
                  const srcMeta = describeVariant(selectedReq.ma_bien_the);
                  const dstMeta = describeVariant(selectedReq.ma_bien_the_moi);
                  return (
                    <div className="font-semibold text-slate-800 space-y-1">
                      <div>
                        {selectedReq.ma_bien_the ? (
                          srcMeta ? (
                            <span>
                              #{selectedReq.ma_bien_the} — {srcMeta.productName} ({srcMeta.label})
                            </span>
                          ) : (
                            `#${selectedReq.ma_bien_the}`
                          )
                        ) : (
                          'Toàn đơn'
                        )}
                      </div>
                      {selectedReq.ma_bien_the_moi ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-indigo-700">
                          <span>
                            → Đổi sang #{selectedReq.ma_bien_the_moi}
                            {dstMeta ? `: ${dstMeta.productName} (${dstMeta.label})` : ''}
                          </span>
                          {dstMeta && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                dstMeta.stock > 0
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {dstMeta.stock > 0 ? `Kho: ${dstMeta.stock}` : 'Hết hàng'}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-500 uppercase mb-1">Lý do khách hàng gửi</p>
              <div className="p-3.5 rounded-xl border border-slate-200 text-sm text-slate-800 whitespace-pre-line">
                {selectedReq.ly_do}
              </div>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {modalError}
              </div>
            )}

            {/* Form xử lý theo state machine */}
            {allowedTransitions.length > 0 ? (
              <form onSubmit={handleProcessSubmit} className="space-y-4 border-t border-slate-100 pt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Chọn trạng thái xử lý tiếp theo
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {allowedTransitions.map((st) => {
                      const active = nextStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setNextStatus(st)}
                          className={`cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {PROCESS_LABELS[st]?.label || st}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Phản hồi gửi khách hàng
                  </label>
                  <textarea
                    rows={3}
                    value={adminReply}
                    onChange={(e) => setAdminReply(e.target.value)}
                    placeholder="Nhập hướng dẫn đổi trả, mã vận đơn hoàn, hoặc lý do từ chối..."
                    className={inputCls}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap gap-2">
                    {selectedReq.trang_thai === 'PENDING' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleAdminCancel}
                        className="cursor-pointer px-3 py-2 rounded-xl border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-bold disabled:opacity-50"
                      >
                        Hủy yêu cầu
                      </button>
                    )}
                    {(selectedReq.trang_thai === 'PENDING' || selectedReq.trang_thai === 'CANCELLED') && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleAdminDelete}
                        className="cursor-pointer px-3 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-bold disabled:opacity-50"
                      >
                        Xóa
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedReq(null)}
                      className="cursor-pointer px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
                    >
                      Đóng
                    </button>
                    <button
                      type="submit"
                      disabled={saving || !nextStatus}
                      className={`cursor-pointer px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-50 ${
                        PROCESS_LABELS[nextStatus]?.btn || 'bg-indigo-600 text-white'
                      }`}
                    >
                      {saving ? 'Đang lưu...' : 'Xác nhận xử lý'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-4 border-t border-slate-100 pt-4">
                {selectedReq.phan_hoi_nhan_vien && (
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase mb-1">Phản hồi từ Quản trị viên</p>
                    <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-sm text-indigo-900 whitespace-pre-line">
                      {selectedReq.phan_hoi_nhan_vien}
                    </div>
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  Yêu cầu này đã ở trạng thái kết thúc (<b>{REQUEST_STATUSES[selectedReq.trang_thai]?.label || selectedReq.trang_thai}</b>) nên không thể chuyển trạng thái thêm.
                </p>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    {selectedReq.trang_thai === 'CANCELLED' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleAdminDelete}
                        className="cursor-pointer px-3.5 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-bold disabled:opacity-50"
                      >
                        Xóa yêu cầu đã hủy
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedReq(null)}
                    className="cursor-pointer px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmModal
        open={Boolean(adminConfirmAction && selectedReq)}
        title={
          adminConfirmAction === 'delete'
            ? 'Xác nhận xóa yêu cầu hậu mãi'
            : 'Xác nhận hủy yêu cầu hậu mãi'
        }
        description={
          selectedReq
            ? adminConfirmAction === 'delete'
              ? `Xóa vĩnh viễn yêu cầu hậu mãi #${selectedReq.ma_yeu_cau}? Hành động này không thể hoàn tác.`
              : `Bạn chắc chắn muốn hủy yêu cầu hậu mãi #${selectedReq.ma_yeu_cau}?`
            : ''
        }
        confirmLabel={adminConfirmAction === 'delete' ? 'Xóa vĩnh viễn' : 'Hủy yêu cầu'}
        tone={adminConfirmAction === 'delete' ? 'danger' : 'warning'}
        loading={saving}
        onConfirm={executeAdminConfirmAction}
        onCancel={() => setAdminConfirmAction(null)}
      />
    </div>
  );
}
