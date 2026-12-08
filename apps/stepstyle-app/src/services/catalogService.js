import axios from 'axios';

export const CATALOG_API_URL =
  import.meta.env.VITE_CATALOG_API_URL || 'http://localhost:8083';

export const FALLBACK_SHOE_IMAGE =
  'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&fit=crop&auto=format';

export const CATALOG_SORT_OPTIONS = [
  { value: 'rankingScore,desc', label: 'Ưu tiên đánh giá tốt & quan tâm' },
  { value: 'soldCount,desc', label: 'Mua nhiều nhất' },
  { value: 'price,asc', label: 'Giá thấp đến cao' },
  { value: 'price,desc', label: 'Giá cao đến thấp' },
  { value: 'createdAt,desc', label: 'Mới nhất' },
];

export const PRICE_RANGE_PRESETS = [
  { key: 'all', label: 'Tất cả mức giá', min: '', max: '' },
  { key: 'under-25', label: 'Dưới 2.5 triệu', min: '', max: '2500000' },
  { key: '25-35', label: '2.5 – 3.5 triệu', min: '2500000', max: '3500000' },
  { key: 'over-35', label: 'Trên 3.5 triệu', min: '3500000', max: '' },
];

const catalogClient = axios.create({
  baseURL: `${CATALOG_API_URL}/api/v1`,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  timeout: 10000,
});

const unwrapCatalogResponse = (response) => {
  const body = response?.data;
  if (body && body.success !== undefined && body.data !== undefined) {
    return body.data;
  }
  return body;
};

/**
 * Tìm kiếm & lọc danh mục giày từ catalog_search_service.
 * Mặc định sắp xếp theo rankingScore,desc (ưu tiên sao cao + nhiều đánh giá + mua nhiều).
 */
export const searchCatalogProducts = async ({
  keyword = '',
  brandId = '',
  categoryId = '',
  size = '',
  color = '',
  minPrice = '',
  maxPrice = '',
  inStockOnly = false,
  page = 0,
  sizePerPage = 12,
  sortBy = 'rankingScore,desc',
} = {}) => {
  const params = {
    page,
    sizePerPage,
    sortBy: sortBy || 'rankingScore,desc',
  };

  if (String(keyword || '').trim()) params.keyword = String(keyword).trim();
  if (brandId !== '' && brandId !== null && brandId !== undefined && brandId !== 'all') {
    params.brandId = Number(brandId);
  }
  if (categoryId !== '' && categoryId !== null && categoryId !== undefined && categoryId !== 'all') {
    params.categoryId = Number(categoryId);
  }
  if (String(size || '').trim()) params.size = String(size).trim();
  if (String(color || '').trim()) params.color = String(color).trim();
  if (minPrice !== '' && minPrice !== null && minPrice !== undefined && !Number.isNaN(Number(minPrice))) {
    params.minPrice = Number(minPrice);
  }
  if (maxPrice !== '' && maxPrice !== null && maxPrice !== undefined && !Number.isNaN(Number(maxPrice))) {
    params.maxPrice = Number(maxPrice);
  }
  if (inStockOnly === true) {
    params.inStockOnly = true;
  }

  const response = await catalogClient.get('/products/search', { params });
  const data = unwrapCatalogResponse(response);

  return {
    content: Array.isArray(data?.content) ? data.content : [],
    pageNo: Number(data?.pageNo ?? 0),
    pageSize: Number(data?.pageSize ?? sizePerPage),
    totalElements: Number(data?.totalElements ?? 0),
    totalPages: Number(data?.totalPages ?? 0),
    last: Boolean(data?.last ?? true),
  };
};

/**
 * Lấy thông tin chi tiết 1 mẫu giày (kèm toàn bộ biến thể size/màu/tồn kho/SKU và metrics).
 */
export const getCatalogProductById = async (productId) => {
  const response = await catalogClient.get(`/products/${productId}`);
  return unwrapCatalogResponse(response);
};

export const getDefaultCatalogVariant = (productDetail) => {
  const variants = Array.isArray(productDetail?.variants) ? productDetail.variants : [];
  return variants.find((v) => Number(v.stockQuantity || 0) > 0) || variants[0] || null;
};

let facetsCache = null;

/**
 * Tổng hợp bộ lọc động (thương hiệu, danh mục, size, màu sắc, khoảng giá, tồn kho)
 * từ toàn bộ dữ liệu thực trong catalog_search_service.
 */
export const getCatalogFacets = async ({ forceRefresh = false } = {}) => {
  if (facetsCache && !forceRefresh) {
    return facetsCache;
  }

  const pageData = await searchCatalogProducts({
    page: 0,
    sizePerPage: 100,
    sortBy: 'rankingScore,desc',
  });

  const summaries = pageData.content || [];
  const detailResults = await Promise.allSettled(
    summaries.map((item) => getCatalogProductById(item.id))
  );

  const brandMap = new Map();
  const categoryMap = new Map();
  const sizeSet = new Set();
  const colorSet = new Set();
  const detailsById = {};
  let minCatalogPrice = Infinity;
  let maxCatalogPrice = 0;

  for (const res of detailResults) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    const detail = res.value;
    detailsById[Number(detail.id)] = detail;

    if (detail.brandId && detail.brandName) {
      brandMap.set(Number(detail.brandId), {
        id: Number(detail.brandId),
        name: detail.brandName,
      });
    }

    if (detail.categoryId && detail.categoryName) {
      categoryMap.set(Number(detail.categoryId), {
        id: Number(detail.categoryId),
        name: detail.categoryName,
      });
    }

    const basePrice = Number(detail.basePrice || 0);
    if (basePrice > 0) {
      minCatalogPrice = Math.min(minCatalogPrice, basePrice);
      maxCatalogPrice = Math.max(maxCatalogPrice, basePrice);
    }

    for (const v of detail.variants || []) {
      if (v.size) sizeSet.add(String(v.size).trim());
      if (v.color) colorSet.add(String(v.color).trim());
      const vPrice = Number(v.priceOverride || basePrice || 0);
      if (vPrice > 0) {
        minCatalogPrice = Math.min(minCatalogPrice, vPrice);
        maxCatalogPrice = Math.max(maxCatalogPrice, vPrice);
      }
    }
  }

  const brands = [...brandMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const categories = [...categoryMap.values()].sort((a, b) => a.id - b.id);
  const sizes = [...sizeSet].sort((a, b) => {
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
  const colors = [...colorSet].sort((a, b) => a.localeCompare(b, 'vi'));

  facetsCache = {
    brands,
    categories,
    sizes,
    colors,
    minCatalogPrice: Number.isFinite(minCatalogPrice) ? minCatalogPrice : 0,
    maxCatalogPrice: maxCatalogPrice > 0 ? maxCatalogPrice : 5000000,
    detailsById,
    totalProducts: summaries.length,
  };

  return facetsCache;
};

export const formatVnd = (amount) => `${Number(amount || 0).toLocaleString('vi-VN')}đ`;

export default {
  searchCatalogProducts,
  getCatalogProductById,
  getCatalogFacets,
  getDefaultCatalogVariant,
  formatVnd,
};
