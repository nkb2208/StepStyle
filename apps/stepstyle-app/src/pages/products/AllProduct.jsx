import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import StarRating from '../../components/aftersales/StarRating';
import { quickAddToCart, showToast } from '../../utils/cartHelper';
import {
  FALLBACK_SHOE_IMAGE,
  formatVnd,
  getCatalogProductById,
  getDefaultCatalogVariant,
} from '../../services/catalogService';

export function CatalogProductCard({ product, detail = null, highlightTop = false }) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  const productId = Number(product.id ?? product.ma_san_pham);
  const name = product.name ?? product.ten_san_pham ?? '';
  const brandName = product.brandName ?? product.thuong_hieu ?? '';
  const categoryName = product.categoryName ?? product.danh_muc?.ten_danh_muc ?? 'StepStyle';
  const price = Number(product.basePrice ?? product.gia_khuyen_mai ?? product.gia_goc ?? 0);
  const imageUrl = product.thumbnailUrl || product.hinh_anh_dai_dien || FALLBACK_SHOE_IMAGE;
  const avgRating = Number(product.avgRating ?? product.metrics?.avgRating ?? 0);
  const reviewCount = Number(product.reviewCount ?? product.metrics?.reviewCount ?? 0);
  const soldCount = Number(product.soldCount ?? product.metrics?.soldCount ?? 0);
  const inStock =
    product.inStock !== undefined
      ? Boolean(product.inStock)
      : (detail?.variants || []).some((v) => Number(v.stockQuantity || 0) > 0);

  const totalStock = detail?.variants
    ? detail.variants.reduce((sum, v) => sum + Number(v.stockQuantity || 0), 0)
    : null;

  const handleQuickAdd = async (e) => {
    e.stopPropagation();
    if (!inStock || adding) return;

    try {
      setAdding(true);
      const resolvedDetail = detail || (await getCatalogProductById(productId));
      const variant = getDefaultCatalogVariant(resolvedDetail);

      if (!variant || Number(variant.stockQuantity || 0) <= 0) {
        showToast('Sản phẩm này hiện đã hết hàng!', 'error');
        return;
      }

      const unitPrice = Number(variant.priceOverride || resolvedDetail?.basePrice || price || 0);
      await quickAddToCart({
        ma_san_pham: productId,
        ma_bien_the: Number(variant.id),
        ten_san_pham: resolvedDetail?.name || name,
        thuong_hieu: resolvedDetail?.brandName || brandName || categoryName,
        don_gia: unitPrice,
        kich_co: String(variant.size || ''),
        mau_sac: variant.color || '',
        hinh_anh: resolvedDetail?.thumbnailUrl || imageUrl,
      });
    } catch (error) {
      console.error('Lỗi thêm nhanh vào giỏ hàng:', error);
      navigate(`/detail/${productId}`);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      onClick={() => navigate(`/detail/${productId}`)}
      className='group hover:shadow-md transition duration-200 rounded-2xl bg-white cursor-pointer flex flex-col overflow-hidden border border-gray-100'
    >
      <div className='relative overflow-hidden bg-gray-50'>
        <img
          className='w-full h-40 sm:h-48 object-cover group-hover:scale-105 transition duration-300'
          src={imageUrl}
          alt={name}
          onError={(e) => {
            e.currentTarget.src = FALLBACK_SHOE_IMAGE;
          }}
        />
        {highlightTop && inStock && (
          <span className='absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-orange-500 text-white text-[11px] font-bold shadow-xs'>
            Được yêu thích
          </span>
        )}
        {!inStock && (
          <span className='absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold shadow-xs'>
            Hết hàng
          </span>
        )}
      </div>

      <div className='p-3 flex flex-col flex-1 justify-between'>
        <div>
          <div className='flex flex-wrap items-center gap-1.5'>
            {brandName && (
              <span className='text-[11px] font-bold text-orange-600 bg-orange-50 rounded-lg px-2 py-0.5'>
                {brandName}
              </span>
            )}
            <span className='text-[11px] font-semibold text-blue-600 bg-blue-50 rounded-lg px-2 py-0.5'>
              {categoryName}
            </span>
          </div>

          <p className='mt-2 text-sm sm:text-base font-semibold text-gray-900 line-clamp-2 min-h-[2.5rem] group-hover:text-orange-500 transition'>
            {name}
          </p>

          <div className='mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs text-gray-500'>
            <div className='flex items-center gap-1'>
              <StarRating value={avgRating} size={13} />
              <span className='font-semibold text-gray-700'>
                {reviewCount > 0 ? avgRating.toFixed(1) : 'Mới'}
              </span>
              {reviewCount > 0 && <span>({reviewCount})</span>}
            </div>
            <span className='text-gray-300'>•</span>
            <span className='font-medium text-gray-600'>Đã bán {soldCount}</span>
          </div>

          {totalStock !== null && (
            <p className='mt-1 text-[11px] text-gray-400'>
              {inStock ? `Kho: ${totalStock} đôi • ${detail.variants.length} biến thể` : 'Tạm hết hàng'}
            </p>
          )}
        </div>

        <div className='mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2'>
          <div className='min-w-0'>
            <p className='text-sm sm:text-base font-bold text-orange-500 truncate'>
              {formatVnd(price)}
            </p>
          </div>
          <button
            type='button'
            disabled={!inStock || adding}
            onClick={handleQuickAdd}
            className={`shrink-0 px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition ${
              !inStock
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'bg-orange-400 hover:bg-orange-500 text-white cursor-pointer disabled:opacity-60'
            }`}
          >
            {adding ? '...' : '+ Giỏ'}
          </button>
        </div>
      </div>
    </div>
  );
}

function AllProduct({
  products = [],
  loading = false,
  detailsById = {},
  highlightTopCount = 0,
  emptyMessage = 'Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.',
  gridClassName = 'gap-3 sm:gap-4 mt-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4',
}) {
  if (loading) {
    return (
      <div className={gridClassName}>
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className='rounded-2xl bg-white border border-gray-100 overflow-hidden animate-pulse'
          >
            <div className='w-full h-40 sm:h-48 bg-gray-200' />
            <div className='p-3 space-y-2.5'>
              <div className='h-4 w-24 bg-gray-200 rounded' />
              <div className='h-4 w-full bg-gray-200 rounded' />
              <div className='h-3 w-2/3 bg-gray-200 rounded' />
              <div className='h-7 w-full bg-gray-200 rounded mt-3' />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!products || products.length === 0) {
    return (
      <div className='mt-6 text-center text-gray-500 py-12 px-4 bg-white rounded-2xl border border-gray-100'>
        <p className='text-base font-semibold text-gray-700'>{emptyMessage}</p>
        <p className='text-xs sm:text-sm text-gray-400 mt-1'>
          Thử bỏ bớt điều kiện size, màu sắc hoặc nới rộng khoảng giá để xem thêm sản phẩm.
        </p>
      </div>
    );
  }

  return (
    <div className={gridClassName}>
      {products.map((product, index) => {
        const productId = Number(product.id ?? product.ma_san_pham);
        return (
          <CatalogProductCard
            key={productId}
            product={product}
            detail={detailsById[productId] || null}
            highlightTop={index < highlightTopCount}
          />
        );
      })}
    </div>
  );
}

export default AllProduct;
