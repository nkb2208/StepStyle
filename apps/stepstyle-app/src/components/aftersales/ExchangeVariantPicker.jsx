import { useEffect, useMemo, useState } from 'react';
import { FALLBACK_PRODUCT_IMAGE, getEffectivePrice } from '../../services/storefrontProductService';

const sumStock = (variants = []) =>
  variants.reduce((acc, v) => acc + Math.max(0, Number(v?.so_luong_kho || 0)), 0);

const getVariantStockBadge = (stock, isCurrent, isSelected) => {
  if (isCurrent) {
    return { text: 'Đang mua', cls: 'bg-gray-200 text-gray-600' };
  }
  if (stock <= 0) {
    return { text: 'Hết hàng', cls: 'bg-gray-100 text-gray-400' };
  }
  if (isSelected) {
    return { text: `✓ Đổi sang (Còn ${stock})`, cls: 'bg-orange-500 text-white' };
  }
  if (stock <= 5) {
    return { text: `Sắp hết (${stock})`, cls: 'bg-amber-100 text-amber-800' };
  }
  return { text: `Còn ${stock}`, cls: 'bg-emerald-100 text-emerald-700' };
};

export default function ExchangeVariantPicker({
  products = [],
  loading = false,
  currentProductId = null,
  currentVariantId = null,
  value = '',
  onChange,
  compact = false,
}) {
  const [mode, setMode] = useState('same'); // 'same' | 'other'
  const [selectedOtherProductId, setSelectedOtherProductId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const currentProduct = useMemo(() => {
    if (!currentProductId) return null;
    return products.find((p) => Number(p.ma_san_pham) === Number(currentProductId)) || null;
  }, [products, currentProductId]);

  const otherProducts = useMemo(() => {
    return products.filter(
      (p) => !currentProductId || Number(p.ma_san_pham) !== Number(currentProductId)
    );
  }, [products, currentProductId]);

  const filteredOtherProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return otherProducts;
    return otherProducts.filter((p) => (p.ten_san_pham || '').toLowerCase().includes(q));
  }, [otherProducts, searchTerm]);

  // Tìm thông tin biến thể đã chọn hiện tại cùng sản phẩm chứa nó
  const selectedSelection = useMemo(() => {
    if (!value) return null;
    for (const p of products) {
      const matchedVar = (p.danh_sach_bien_the || []).find(
        (v) => String(v.ma_bien_the) === String(value)
      );
      if (matchedVar) {
        return { product: p, variant: matchedVar };
      }
    }
    return null;
  }, [products, value]);

  // Tự chuyển tab & chọn đúng sản phẩm nếu `value` ban đầu thuộc một mẫu khác (VD: mở modal chỉnh sửa)
  useEffect(() => {
    if (!value) return;
    if (selectedSelection) {
      const prodId = Number(selectedSelection.product.ma_san_pham);
      if (currentProductId && prodId === Number(currentProductId)) {
        setMode('same');
      } else {
        setMode('other');
        setSelectedOtherProductId(String(prodId));
      }
    }
  }, [value, selectedSelection, currentProductId]);

  // Khi sản phẩm hiện tại thay đổi và không còn `value`, ưu tiên tab "Cùng mẫu" nếu tìm thấy sản phẩm
  useEffect(() => {
    if (value) return;
    if (currentProduct) {
      setMode('same');
    } else if (otherProducts.length > 0) {
      setMode('other');
    }
  }, [currentProduct, otherProducts.length, value]);

  const activeOtherProduct = useMemo(() => {
    if (selectedOtherProductId) {
      const found = otherProducts.find(
        (p) => Number(p.ma_san_pham) === Number(selectedOtherProductId)
      );
      if (found) return found;
    }
    return otherProducts.find((p) => sumStock(p.danh_sach_bien_the) > 0) || otherProducts[0] || null;
  }, [otherProducts, selectedOtherProductId]);

  const renderVariantGrid = (variantsList = []) => {
    if (!variantsList || variantsList.length === 0) {
      return (
        <p className="text-xs text-gray-500 py-2">
          Sản phẩm này hiện chưa có phân loại size/màu để hiển thị.
        </p>
      );
    }

    return (
      <div className={`grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
        {variantsList.map((v) => {
          const stock = Math.max(0, Number(v?.so_luong_kho || 0));
          const isCurrent =
            currentVariantId !== null &&
            currentVariantId !== '' &&
            Number(v.ma_bien_the) === Number(currentVariantId);
          const isOut = stock <= 0;
          const isSelected = String(v.ma_bien_the) === String(value);
          const disabled = isCurrent || isOut;
          const badge = getVariantStockBadge(stock, isCurrent, isSelected);

          return (
            <button
              key={v.ma_bien_the}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onChange?.(isSelected ? '' : String(v.ma_bien_the));
              }}
              className={`rounded-xl border p-2.5 text-left transition flex flex-col justify-between gap-1.5 ${
                isCurrent
                  ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                  : isOut
                    ? 'bg-gray-50 border-gray-200 text-gray-400 opacity-70 cursor-not-allowed'
                    : isSelected
                      ? 'bg-orange-50 border-orange-500 ring-1 ring-orange-300 cursor-pointer shadow-2xs'
                      : 'bg-white border-gray-200 hover:border-orange-300 hover:bg-orange-50/30 cursor-pointer'
              }`}
            >
              <div className="space-y-0.5">
                <p
                  className={`text-xs sm:text-sm font-bold leading-tight ${
                    disabled ? 'text-gray-500' : isSelected ? 'text-orange-700' : 'text-gray-900'
                  }`}
                >
                  Size {v.kich_co || 'Tiêu chuẩn'}
                </p>
                {v.mau_sac && (
                  <p className="text-[11px] text-gray-500 truncate">Màu {v.mau_sac}</p>
                )}
              </div>
              <span
                className={`inline-block w-fit px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}
              >
                {badge.text}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  if (loading && products.length === 0) {
    return (
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-xs sm:text-sm text-indigo-800">
        Đang tải danh sách size / màu còn trong kho...
      </div>
    );
  }

  if (!loading && products.length === 0) {
    return (
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-xs sm:text-sm text-indigo-900 leading-relaxed">
        <b>Gợi ý đổi hàng:</b> Hiện chưa tải được tồn kho chi tiết. Bạn vẫn có thể gửi yêu cầu và ghi rõ{' '}
        <b>size hoặc màu sắc muốn đổi sang</b> ở phần lý do bên dưới để StepStyle hỗ trợ ngay.
      </div>
    );
  }

  const sameProductVariants = currentProduct?.danh_sach_bien_the || [];
  const sameInStockCount = sameProductVariants.filter(
    (v) => Number(v.so_luong_kho || 0) > 0 && Number(v.ma_bien_the) !== Number(currentVariantId)
  ).length;

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs sm:text-sm font-bold text-indigo-950">
            Chọn size / màu muốn đổi sang (hiển thị tồn kho thực tế)
          </p>
          <p className="text-[11px] sm:text-xs text-indigo-800/80 mt-0.5">
            Bạn có thể chọn trực tiếp phân loại còn hàng hoặc bỏ trống để nhân viên tư vấn thêm.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-white border border-indigo-200 p-0.5 self-start sm:self-auto shrink-0">
          {currentProduct && (
            <button
              type="button"
              onClick={() => setMode('same')}
              className={`cursor-pointer px-3 py-1.5 rounded-md text-xs font-bold transition ${
                mode === 'same'
                  ? 'bg-orange-500 text-white shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Cùng mẫu
            </button>
          )}
          {otherProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setMode('other')}
              className={`cursor-pointer px-3 py-1.5 rounded-md text-xs font-bold transition ${
                mode === 'other'
                  ? 'bg-orange-500 text-white shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Đổi sang mẫu khác
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: CÙNG MẪU */}
      {mode === 'same' && currentProduct && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-indigo-100">
            <img
              src={currentProduct.hinh_anh_dai_dien || FALLBACK_PRODUCT_IMAGE}
              alt={currentProduct.ten_san_pham}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
              }}
              className="w-11 h-11 rounded-lg object-cover bg-gray-100 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                {currentProduct.ten_san_pham}
              </p>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">
                {sameInStockCount > 0
                  ? `Có ${sameInStockCount} phân loại khác đang còn hàng sẵn sàng đổi`
                  : 'Các size/màu khác của mẫu này hiện tạm hết hàng — bạn có thể thử tab Đổi sang mẫu khác'}
              </p>
            </div>
          </div>

          {renderVariantGrid(sameProductVariants)}
        </div>
      )}

      {/* TAB 2: ĐỔI SANG MẪU KHÁC */}
      {mode === 'other' && otherProducts.length > 0 && (
        <div className="space-y-3">
          {otherProducts.length > 4 && (
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm tên mẫu giày muốn đổi sang..."
              className="w-full px-3 py-2 text-xs sm:text-sm border border-indigo-200 rounded-xl bg-white outline-none focus:border-orange-400"
            />
          )}

          {filteredOtherProducts.length === 0 ? (
            <p className="text-xs text-gray-500 py-2">
              Không tìm thấy mẫu sản phẩm nào phù hợp với từ khóa "{searchTerm}".
            </p>
          ) : (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                compact ? 'max-h-44' : 'max-h-56'
              } overflow-y-auto pr-1`}
            >
              {filteredOtherProducts.map((p) => {
                const total = sumStock(p.danh_sach_bien_the);
                const isActive = activeOtherProduct && Number(activeOtherProduct.ma_san_pham) === Number(p.ma_san_pham);
                const price = getEffectivePrice(p);
                return (
                  <button
                    key={p.ma_san_pham}
                    type="button"
                    onClick={() => setSelectedOtherProductId(String(p.ma_san_pham))}
                    className={`cursor-pointer flex items-center gap-2.5 p-2 rounded-xl border text-left transition ${
                      isActive
                        ? 'bg-orange-50 border-orange-500 ring-1 ring-orange-300'
                        : 'bg-white border-gray-200 hover:border-orange-300'
                    } ${total <= 0 ? 'opacity-65' : ''}`}
                  >
                    <img
                      src={p.hinh_anh_dai_dien || FALLBACK_PRODUCT_IMAGE}
                      alt={p.ten_san_pham}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                      }}
                      className="w-10 h-10 rounded-lg object-cover bg-gray-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-gray-900 truncate">{p.ten_san_pham}</p>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-[11px] font-semibold text-orange-600">
                          {price > 0 ? `${price.toLocaleString('vi-VN')}đ` : ''}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            total > 0
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {total > 0 ? `Còn ${total}` : 'Hết hàng'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeOtherProduct && (
            <div className="space-y-2 pt-2 border-t border-indigo-100">
              <p className="text-xs font-bold text-gray-800">
                Phân loại của <span className="text-orange-600">{activeOtherProduct.ten_san_pham}</span>:
              </p>
              {renderVariantGrid(activeOtherProduct.danh_sach_bien_the || [])}
            </div>
          )}
        </div>
      )}

      {/* Footer trạng thái lựa chọn */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-100 text-xs">
        {selectedSelection ? (
          <>
            <span className="text-gray-800 font-medium">
              Đã chọn đổi sang:{' '}
              <b className="text-orange-600">
                {selectedSelection.product.ten_san_pham} — Size{' '}
                {selectedSelection.variant.kich_co || 'Tiêu chuẩn'}
                {selectedSelection.variant.mau_sac
                  ? ` · Màu ${selectedSelection.variant.mau_sac}`
                  : ''}
              </b>{' '}
              <span className="text-emerald-700 font-semibold">
                (Còn {Math.max(0, Number(selectedSelection.variant.so_luong_kho || 0))} trong kho)
              </span>
            </span>
            <button
              type="button"
              onClick={() => onChange?.('')}
              className="cursor-pointer font-bold text-gray-500 hover:text-red-600 underline shrink-0"
            >
              Bỏ chọn
            </button>
          </>
        ) : (
          <span className="text-gray-500">
            Không bắt buộc — bạn có thể chọn phân loại còn hàng ngay hoặc để cửa hàng tư vấn sau.
          </span>
        )}
      </div>
    </div>
  );
}
