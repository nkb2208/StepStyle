import axios from 'axios';

const CATALOG_API_URL = (
  import.meta.env.VITE_CATALOG_API_URL ||
  import.meta.env.VITE_PRODUCT_API_URL ||
  'http://localhost:8083'
).replace(/\/+$/, '');

const publicProductClient = axios.create({
  baseURL: CATALOG_API_URL,
  headers: { 'Content-Type': 'application/json' },
});

export const FALLBACK_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&fit=crop&auto=format';

const unwrapApiData = (payload) => {
  if (payload && typeof payload === 'object' && payload.success !== undefined && payload.data !== undefined) {
    return payload.data;
  }
  return payload;
};

const cleanParams = (params = {}) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

export const normalizeVariant = (v, fallbackImage = '') => {
  if (!v) return null;
  const id = v.id ?? v.ma_bien_the;
  const productId = v.productId ?? v.ma_san_pham ?? null;
  const priceOverride = v.priceOverride != null ? Number(v.priceOverride) : null;
  const effectivePrice = Number(v.effectivePrice ?? v.priceOverride ?? v.gia_ban_rieng ?? 0);
  const stockQuantity = Number(v.stockQuantity ?? v.so_luong_kho ?? 0);
  const size = v.size ?? v.kich_co ?? '';
  const color = v.color ?? v.mau_sac ?? '';
  const image = v.hinh_anh_bien_the || v.image || fallbackImage || FALLBACK_PRODUCT_IMAGE;

  return {
    ...v,
    id,
    ma_bien_the: id,
    productId,
    ma_san_pham: productId,
    sku: v.sku || '',
    size: String(size),
    kich_co: String(size),
    color,
    mau_sac: color,
    priceOverride,
    effectivePrice,
    gia_ban_rieng: effectivePrice,
    stockQuantity,
    so_luong_kho: stockQuantity,
    hinh_anh_bien_the: image,
  };
};

export const normalizeProduct = (p) => {
  if (!p) return null;
  const id = p.id ?? p.ma_san_pham;
  const name = p.name ?? p.ten_san_pham ?? '';
  const basePrice = Number(p.basePrice ?? p.gia_goc ?? 0);
  const effectivePrice = Number(p.effectivePrice ?? basePrice);
  const promoPrice =
    p.gia_khuyen_mai != null
      ? Number(p.gia_khuyen_mai)
      : effectivePrice > 0 && effectivePrice < basePrice
        ? effectivePrice
        : 0;
  const thumbnailUrl = p.thumbnailUrl || p.hinh_anh_dai_dien || FALLBACK_PRODUCT_IMAGE;

  const categoryId = p.categoryId ?? p.ma_danh_muc ?? p.danh_muc?.ma_danh_muc ?? null;
  const categoryName = p.categoryName ?? p.danh_muc?.ten_danh_muc ?? '';
  const brandId = p.brandId ?? p.ma_thuong_hieu ?? null;
  const brandName = p.brandName ?? p.thuong_hieu ?? '';

  const rawVariants = Array.isArray(p.variants)
    ? p.variants
    : Array.isArray(p.danh_sach_bien_the)
      ? p.danh_sach_bien_the
      : [];
  const variants = rawVariants.map((v) => normalizeVariant(v, thumbnailUrl));

  const metrics = p.metrics || {};
  const avgRating = Number(p.avgRating ?? metrics.avgRating ?? 0);
  const reviewCount = Number(p.reviewCount ?? metrics.reviewCount ?? 0);
  const soldCount = Number(p.soldCount ?? metrics.soldCount ?? 0);
  const rankingScore = Number(p.rankingScore ?? metrics.rankingScore ?? 0);
  const inStock =
    typeof p.inStock === 'boolean'
      ? p.inStock
      : variants.some((v) => Number(v.so_luong_kho) > 0);

  return {
    ...p,
    id,
    ma_san_pham: id,
    name,
    ten_san_pham: name,
    slug: p.slug || '',
    description: p.description ?? p.mo_ta ?? '',
    mo_ta: p.description ?? p.mo_ta ?? '',
    basePrice,
    effectivePrice: effectivePrice || basePrice,
    gia_goc: basePrice,
    gia_khuyen_mai: promoPrice,
    thumbnailUrl,
    hinh_anh_dai_dien: thumbnailUrl,
    status: p.status ?? p.trang_thai ?? 'ACTIVE',
    trang_thai: p.status ?? p.trang_thai ?? 'ACTIVE',
    brandId,
    ma_thuong_hieu: brandId,
    brandName,
    thuong_hieu: brandName,
    categoryId,
    ma_danh_muc: categoryId,
    categoryName,
    danh_muc: {
      id: categoryId,
      ma_danh_muc: categoryId,
      name: categoryName,
      ten_danh_muc: categoryName,
    },
    variants,
    danh_sach_bien_the: variants,
    avgRating,
    reviewCount,
    soldCount,
    rankingScore,
    inStock,
  };
};

export const normalizeCategory = (c) => {
  if (!c) return null;
  const id = c.id ?? c.ma_danh_muc;
  const name = c.name ?? c.ten_danh_muc ?? '';
  const description = c.description ?? c.mo_ta ?? '';
  return {
    ...c,
    id,
    ma_danh_muc: id,
    name,
    ten_danh_muc: name,
    description,
    mo_ta: description,
  };
};

export const normalizeBrand = (b) => {
  if (!b) return null;
  const id = b.id ?? b.ma_thuong_hieu;
  const name = b.name ?? b.ten_thuong_hieu ?? '';
  const logoUrl = b.logoUrl ?? b.logo_url ?? '';
  return {
    ...b,
    id,
    ma_thuong_hieu: id,
    name,
    ten_thuong_hieu: name,
    logoUrl,
  };
};

export const getEffectivePrice = (product) => {
  const promo = Number(product?.gia_khuyen_mai || 0);
  const orig = Number(product?.gia_goc ?? product?.basePrice ?? 0);
  if (promo > 0 && (orig === 0 || promo < orig)) {
    return promo;
  }
  const eff = Number(product?.effectivePrice || 0);
  return eff > 0 ? eff : orig;
};

export const getDefaultVariant = (product) => {
  const variants = product?.danh_sach_bien_the || product?.variants || [];
  return variants.find((v) => Number(v.so_luong_kho ?? v.stockQuantity) > 0) || variants[0] || null;
};

export const searchPublicProducts = async (params = {}) => {
  const queryParams = cleanParams({
    page: 0,
    sizePerPage: 100,
    ...params,
  });
  const response = await publicProductClient.get('/api/v1/products/search', { params: queryParams });
  const data = unwrapApiData(response.data);
  const rawList = Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : [];
  return {
    items: rawList.map(normalizeProduct),
    pageNo: data?.pageNo ?? 0,
    pageSize: data?.pageSize ?? rawList.length,
    totalElements: data?.totalElements ?? rawList.length,
    totalPages: data?.totalPages ?? 1,
    last: data?.last ?? true,
  };
};

export const getPublicProducts = async (params = {}) => {
  const result = await searchPublicProducts(params);
  return result.items;
};

export const getPublicProductById = async (id) => {
  const response = await publicProductClient.get(`/api/v1/products/${id}`);
  const data = unwrapApiData(response.data);
  return normalizeProduct(data);
};

export const getPublicCategories = async () => {
  const response = await publicProductClient.get('/api/v1/categories');
  const data = unwrapApiData(response.data);
  const list = Array.isArray(data) ? data : [];
  return list.map(normalizeCategory);
};

export const getPublicBrands = async () => {
  const response = await publicProductClient.get('/api/v1/brands');
  const data = unwrapApiData(response.data);
  const list = Array.isArray(data) ? data : [];
  return list.map(normalizeBrand);
};

export default {
  searchPublicProducts,
  getPublicProducts,
  getPublicProductById,
  getPublicCategories,
  getPublicBrands,
};
