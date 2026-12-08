import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import NavBar from '../layouts/NavBar';
import Footer from '../layouts/Footer';
import AllProduct from './products/AllProduct';
import {
  CATALOG_SORT_OPTIONS,
  PRICE_RANGE_PRESETS,
  formatVnd,
  getCatalogFacets,
  searchCatalogProducts,
} from '../services/catalogService';

const PAGE_SIZE = 12;

function ProductPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Đọc bộ lọc trực tiếp từ URL (hỗ trợ cả ?category= cũ và ?categoryId= mới)
  const debouncedKeyword = searchParams.get('keyword') || '';
  const selectedCategory = searchParams.get('categoryId') || searchParams.get('category') || 'all';
  const selectedBrand = searchParams.get('brandId') || 'all';
  const selectedSize = searchParams.get('size') || '';
  const selectedColor = searchParams.get('color') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const inStockOnly = searchParams.get('inStockOnly') === 'true';
  const sortBy = searchParams.get('sortBy') || 'rankingScore,desc';
  const page = Math.max(0, Number(searchParams.get('page') || 0));

  const [keywordInput, setKeywordInput] = useState(debouncedKeyword);
  const [prevUrlKeyword, setPrevUrlKeyword] = useState(debouncedKeyword);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  if (debouncedKeyword !== prevUrlKeyword) {
    setPrevUrlKeyword(debouncedKeyword);
    setKeywordInput(debouncedKeyword);
  }

  const updateParams = useCallback(
    (updates, { resetPage = true } = {}) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('category');

          for (const [key, value] of Object.entries(updates)) {
            if (
              value === '' ||
              value === null ||
              value === undefined ||
              value === false ||
              (key === 'categoryId' && value === 'all') ||
              (key === 'brandId' && value === 'all') ||
              (key === 'sortBy' && value === 'rankingScore,desc') ||
              (key === 'page' && Number(value) <= 0)
            ) {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          }

          if (resetPage && !('page' in updates)) {
            next.delete('page');
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const [facets, setFacets] = useState({
    brands: [],
    categories: [],
    sizes: [],
    colors: [],
    minCatalogPrice: 0,
    maxCatalogPrice: 5000000,
    detailsById: {},
    totalProducts: 0,
  });

  const [searchResult, setSearchResult] = useState({
    content: [],
    pageNo: 0,
    pageSize: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
    last: true,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Tải danh sách bộ lọc động (thương hiệu, danh mục, size, màu sắc) từ catalog_search_service
  useEffect(() => {
    let active = true;
    getCatalogFacets()
      .then((data) => {
        if (active && data) setFacets(data);
      })
      .catch((err) => {
        console.error('Lỗi tải bộ lọc danh mục:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounce từ khóa tìm kiếm 300ms để giảm request dư thừa
  useEffect(() => {
    const trimmed = keywordInput.trim();
    if (trimmed === debouncedKeyword) return undefined;
    const timer = setTimeout(() => {
      updateParams({ keyword: trimmed });
    }, 300);
    return () => clearTimeout(timer);
  }, [keywordInput, debouncedKeyword, updateParams]);

  // Gọi trực tiếp GET /api/v1/products/search trên catalog_search_service
  useEffect(() => {
    let active = true;
    const fetchProducts = async () => {
      try {
        setLoading(true);
        setErrorMsg('');
        const data = await searchCatalogProducts({
          keyword: debouncedKeyword,
          categoryId: selectedCategory,
          brandId: selectedBrand,
          size: selectedSize,
          color: selectedColor,
          minPrice,
          maxPrice,
          inStockOnly,
          page,
          sizePerPage: PAGE_SIZE,
          sortBy,
        });
        if (active) setSearchResult(data);
      } catch (err) {
        console.error('Lỗi tìm kiếm sản phẩm từ catalog_search_service:', err);
        if (active) {
          setErrorMsg('Không thể kết nối tới dịch vụ danh mục & tìm kiếm. Vui lòng thử lại.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchProducts();
    return () => {
      active = false;
    };
  }, [
    debouncedKeyword,
    selectedCategory,
    selectedBrand,
    selectedSize,
    selectedColor,
    minPrice,
    maxPrice,
    inStockOnly,
    page,
    sortBy,
  ]);

  const handleResetFilters = () => {
    setKeywordInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (debouncedKeyword) {
      chips.push({
        key: 'keyword',
        label: `Từ khóa: "${debouncedKeyword}"`,
        onRemove: () => {
          setKeywordInput('');
          updateParams({ keyword: '' });
        },
      });
    }
    if (selectedCategory !== 'all') {
      const catName =
        facets.categories.find((c) => String(c.id) === String(selectedCategory))?.name ||
        `Danh mục #${selectedCategory}`;
      chips.push({
        key: 'category',
        label: `Danh mục: ${catName}`,
        onRemove: () => updateParams({ categoryId: 'all' }),
      });
    }
    if (selectedBrand !== 'all') {
      const brandName =
        facets.brands.find((b) => String(b.id) === String(selectedBrand))?.name ||
        `Thương hiệu #${selectedBrand}`;
      chips.push({
        key: 'brand',
        label: `Hãng: ${brandName}`,
        onRemove: () => updateParams({ brandId: 'all' }),
      });
    }
    if (selectedSize) {
      chips.push({
        key: 'size',
        label: `Size ${selectedSize}`,
        onRemove: () => updateParams({ size: '' }),
      });
    }
    if (selectedColor) {
      chips.push({
        key: 'color',
        label: `Màu: ${selectedColor}`,
        onRemove: () => updateParams({ color: '' }),
      });
    }
    if (minPrice !== '' || maxPrice !== '') {
      const minText = minPrice !== '' ? formatVnd(minPrice) : '0đ';
      const maxText = maxPrice !== '' ? formatVnd(maxPrice) : 'Không giới hạn';
      chips.push({
        key: 'price',
        label: `Giá: ${minText} – ${maxText}`,
        onRemove: () => updateParams({ minPrice: '', maxPrice: '' }),
      });
    }
    if (inStockOnly) {
      chips.push({
        key: 'inStock',
        label: 'Chỉ sản phẩm còn hàng',
        onRemove: () => updateParams({ inStockOnly: false }),
      });
    }
    return chips;
  }, [
    debouncedKeyword,
    selectedCategory,
    selectedBrand,
    selectedSize,
    selectedColor,
    minPrice,
    maxPrice,
    inStockOnly,
    facets.categories,
    facets.brands,
    updateParams,
  ]);

  const selectedCategoryName =
    selectedCategory === 'all'
      ? 'Danh mục giày StepStyle'
      : facets.categories.find((c) => String(c.id) === String(selectedCategory))?.name ||
        'Danh mục giày StepStyle';

  const isPricePresetActive = (preset) =>
    String(minPrice) === String(preset.min) && String(maxPrice) === String(preset.max);

  return (
    <div className='bg-gray-100 min-h-screen flex flex-col'>
      <NavBar />

      <div className='max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-10 py-6 sm:py-8 flex-1'>
        {/* Tiêu đề & số lượng kết quả */}
        <div className='flex flex-col sm:flex-row sm:items-end justify-between gap-2'>
          <div>
            <h1 className='text-2xl sm:text-3xl font-bold text-gray-900'>{selectedCategoryName}</h1>
            <p className='text-sm text-gray-500 mt-0.5'>
              Tìm thấy <span className='font-bold text-gray-800'>{searchResult.totalElements}</span> sản phẩm phù hợp
            </p>
          </div>

          <button
            type='button'
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className='lg:hidden inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-bold text-gray-700 cursor-pointer'
          >
            <span>{mobileFiltersOpen ? 'Ẩn bộ lọc' : 'Mở bộ lọc tìm kiếm'}</span>
            {activeFilterChips.length > 0 && (
              <span className='px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-xs'>
                {activeFilterChips.length}
              </span>
            )}
          </button>
        </div>

        <div className='flex flex-col lg:flex-row gap-6 mt-5'>
          {/* Cột bộ lọc tìm kiếm (Danh mục, Thương hiệu, Size, Màu, Khoảng giá, Tồn kho) */}
          <aside
            className={`w-full lg:w-72 shrink-0 ${
              mobileFiltersOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className='bg-white p-4 sm:p-5 rounded-2xl shadow-xs border border-gray-100 space-y-5 lg:sticky lg:top-24'>
              <div className='flex items-center justify-between border-b border-gray-100 pb-3'>
                <p className='text-base font-bold text-gray-900'>Bộ lọc tìm kiếm</p>
                {activeFilterChips.length > 0 && (
                  <button
                    type='button'
                    onClick={handleResetFilters}
                    className='text-xs font-bold text-orange-500 hover:underline cursor-pointer'
                  >
                    Đặt lại
                  </button>
                )}
              </div>

              {/* 1. Danh mục */}
              <div>
                <p className='text-xs font-bold uppercase tracking-wide text-gray-500'>Danh mục</p>
                <div className='mt-2 flex flex-wrap lg:flex-col gap-1.5'>
                  <button
                    type='button'
                    onClick={() => updateParams({ categoryId: 'all' })}
                    className={`px-3 py-2 text-sm font-semibold rounded-xl text-left transition cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-orange-400 text-white'
                        : 'bg-gray-50 lg:bg-transparent text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    Tất cả danh mục
                  </button>
                  {facets.categories.map((cat) => {
                    const active = String(selectedCategory) === String(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type='button'
                        onClick={() => updateParams({ categoryId: String(cat.id) })}
                        className={`px-3 py-2 text-sm font-semibold rounded-xl text-left transition cursor-pointer ${
                          active
                            ? 'bg-orange-400 text-white'
                            : 'bg-gray-50 lg:bg-transparent text-gray-700 hover:bg-gray-100'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Thương hiệu */}
              {facets.brands.length > 0 && (
                <div className='pt-4 border-t border-gray-100'>
                  <p className='text-xs font-bold uppercase tracking-wide text-gray-500'>
                    Thương hiệu
                  </p>
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    <button
                      type='button'
                      onClick={() => updateParams({ brandId: 'all' })}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                        selectedBrand === 'all'
                          ? 'bg-orange-400 border-orange-400 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:border-orange-300'
                      }`}
                    >
                      Tất cả
                    </button>
                    {facets.brands.map((brand) => {
                      const active = String(selectedBrand) === String(brand.id);
                      return (
                        <button
                          key={brand.id}
                          type='button'
                          onClick={() => updateParams({ brandId: active ? 'all' : String(brand.id) })}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                            active
                              ? 'bg-orange-400 border-orange-400 text-white'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-orange-300'
                          }`}
                        >
                          {brand.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 3. Biến thể kích cỡ (Size) */}
              {facets.sizes.length > 0 && (
                <div className='pt-4 border-t border-gray-100'>
                  <p className='text-xs font-bold uppercase tracking-wide text-gray-500'>
                    Kích cỡ (Size)
                  </p>
                  <div className='mt-2 grid grid-cols-4 gap-1.5'>
                    {facets.sizes.map((sizeVal) => {
                      const active = selectedSize === sizeVal;
                      return (
                        <button
                          key={sizeVal}
                          type='button'
                          onClick={() => updateParams({ size: active ? '' : sizeVal })}
                          className={`py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${
                            active
                              ? 'bg-orange-400 border-orange-400 text-white'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-orange-300'
                          }`}
                        >
                          {sizeVal}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. Biến thể màu sắc */}
              {facets.colors.length > 0 && (
                <div className='pt-4 border-t border-gray-100'>
                  <p className='text-xs font-bold uppercase tracking-wide text-gray-500'>Màu sắc</p>
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {facets.colors.map((colorVal) => {
                      const active = selectedColor === colorVal;
                      return (
                        <button
                          key={colorVal}
                          type='button'
                          onClick={() => updateParams({ color: active ? '' : colorVal })}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                            active
                              ? 'bg-orange-400 border-orange-400 text-white'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-orange-300'
                          }`}
                        >
                          {colorVal}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5. Khoảng giá (Range giá) */}
              <div className='pt-4 border-t border-gray-100'>
                <p className='text-xs font-bold uppercase tracking-wide text-gray-500'>Khoảng giá</p>
                <div className='mt-2 flex flex-wrap gap-1.5'>
                  {PRICE_RANGE_PRESETS.map((preset) => {
                    const active = isPricePresetActive(preset);
                    return (
                      <button
                        key={preset.key}
                        type='button'
                        onClick={() => updateParams({ minPrice: preset.min, maxPrice: preset.max })}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                          active
                            ? 'bg-orange-400 border-orange-400 text-white'
                            : 'bg-white border-gray-200 text-gray-700 hover:border-orange-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className='mt-2.5 grid grid-cols-2 gap-2'>
                  <input
                    type='number'
                    min={0}
                    step={100000}
                    value={minPrice}
                    onChange={(e) => updateParams({ minPrice: e.target.value })}
                    placeholder='Từ (đ)'
                    className='w-full px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:border-orange-400'
                  />
                  <input
                    type='number'
                    min={0}
                    step={100000}
                    value={maxPrice}
                    onChange={(e) => updateParams({ maxPrice: e.target.value })}
                    placeholder='Đến (đ)'
                    className='w-full px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:border-orange-400'
                  />
                </div>
              </div>

              {/* 6. Lọc tồn kho */}
              <div className='pt-4 border-t border-gray-100'>
                <label className='flex items-center gap-2.5 cursor-pointer select-none'>
                  <input
                    type='checkbox'
                    checked={inStockOnly}
                    onChange={(e) => updateParams({ inStockOnly: e.target.checked })}
                    className='w-4 h-4 accent-orange-500 rounded cursor-pointer'
                  />
                  <span className='text-sm font-semibold text-gray-700'>
                    Chỉ hiện sản phẩm còn hàng
                  </span>
                </label>
              </div>
            </div>
          </aside>

          {/* Cột danh sách kết quả */}
          <div className='flex-1 min-w-0'>
            <div className='flex flex-col sm:flex-row items-stretch sm:items-center gap-3'>
              <form className='flex-1' onSubmit={(e) => e.preventDefault()}>
                <div className='relative flex items-center'>
                  <div className='absolute left-3 text-gray-400 pointer-events-none'>
                    <svg
                      xmlns='http://www.w3.org/2000/svg'
                      width='18'
                      height='18'
                      viewBox='0 0 24 24'
                      fill='none'
                      stroke='currentColor'
                      strokeWidth='2'
                      strokeLinecap='round'
                      strokeLinejoin='round'
                    >
                      <circle cx='11' cy='11' r='8' />
                      <line x1='21' y1='21' x2='16.65' y2='16.65' />
                    </svg>
                  </div>
                  <input
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    className='w-full pl-10 pr-9 py-2.5 text-sm sm:text-base border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400'
                    type='text'
                    placeholder='Tìm theo tên giày, dòng sản phẩm, mô tả...'
                  />
                  {keywordInput && (
                    <button
                      type='button'
                      onClick={() => {
                        setKeywordInput('');
                        updateParams({ keyword: '' });
                      }}
                      aria-label='Xóa từ khóa'
                      className='absolute right-3 text-gray-400 hover:text-gray-700 text-sm font-bold cursor-pointer'
                    >
                      ×
                    </button>
                  )}
                </div>
              </form>

              <div className='w-full sm:w-64 shrink-0'>
                <select
                  value={sortBy}
                  onChange={(e) => updateParams({ sortBy: e.target.value })}
                  className='bg-white rounded-xl border border-orange-400 px-3 py-2.5 text-sm font-semibold text-gray-800 w-full outline-none cursor-pointer'
                >
                  {CATALOG_SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {sortBy === 'rankingScore,desc' && (
              <p className='mt-2.5 text-xs text-gray-500'>
                Ưu tiên hiển thị sản phẩm có điểm đánh giá cao, nhiều nhận xét và lượt mua nhiều nhất.
              </p>
            )}

            {/* Chip hiển thị các bộ lọc đang áp dụng */}
            {activeFilterChips.length > 0 && (
              <div className='mt-3 flex flex-wrap items-center gap-2'>
                {activeFilterChips.map((chip) => (
                  <span
                    key={chip.key}
                    className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-xs font-semibold text-orange-700'
                  >
                    <span>{chip.label}</span>
                    <button
                      type='button'
                      onClick={chip.onRemove}
                      className='hover:text-orange-900 font-bold cursor-pointer'
                      aria-label={`Xóa bộ lọc ${chip.label}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type='button'
                  onClick={handleResetFilters}
                  className='text-xs font-semibold text-gray-500 hover:text-orange-500 underline cursor-pointer'
                >
                  Xóa tất cả
                </button>
              </div>
            )}

            {errorMsg && (
              <div className='mt-4 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-600'>
                {errorMsg}
              </div>
            )}

            <AllProduct
              products={searchResult.content}
              loading={loading}
              detailsById={facets.detailsById}
              highlightTopCount={
                page === 0 && sortBy === 'rankingScore,desc' && activeFilterChips.length === 0
                  ? 3
                  : 0
              }
            />

            {/* Phân trang từ backend */}
            {!loading && searchResult.totalPages > 1 && (
              <div className='mt-6 flex items-center justify-center gap-2'>
                <button
                  type='button'
                  disabled={page <= 0}
                  onClick={() => updateParams({ page: Math.max(0, page - 1) }, { resetPage: false })}
                  className='px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:border-orange-400 disabled:opacity-40 cursor-pointer'
                >
                  ← Trước
                </button>
                <span className='px-3 py-2 text-sm font-semibold text-gray-600'>
                  Trang {searchResult.pageNo + 1} / {searchResult.totalPages}
                </span>
                <button
                  type='button'
                  disabled={searchResult.last}
                  onClick={() => updateParams({ page: page + 1 }, { resetPage: false })}
                  className='px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:border-orange-400 disabled:opacity-40 cursor-pointer'
                >
                  Sau →
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}

export default ProductPage;
