import { productApiClient } from './adminApiClient';
import {
  normalizeProduct,
  normalizeVariant,
  normalizeCategory,
  normalizeBrand,
} from './storefrontProductService';

const cleanParams = (params = {}) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

const generateSku = (prefix = 'SS', size = '', color = '', idx = 0) => {
  const cleanSize = String(size || 'OS').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const cleanColor = String(color || 'STD').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${cleanSize}-${cleanColor}-${idx + 1}-${rand}`;
};

const mapVariantInput = (v, index = 0) => {
  const size = String(v.size ?? v.kich_co ?? '').trim();
  const color = String(v.color ?? v.mau_sac ?? '').trim();
  const stockQuantity = Number.parseInt(v.stockQuantity ?? v.so_luong_kho ?? v.stock ?? 0, 10) || 0;
  const priceRaw = v.priceOverride ?? v.gia_ban_rieng;
  const priceOverride = priceRaw != null && priceRaw !== '' && Number(priceRaw) > 0 ? Number(priceRaw) : null;
  const sku = (v.sku && String(v.sku).trim()) || generateSku('SS', size, color, index);

  return {
    sku,
    size,
    color,
    priceOverride,
    stockQuantity,
  };
};

// Products
export const getProducts = async (params = {}) => {
  const queryParams = cleanParams({
    page: 0,
    sizePerPage: 100,
    ...params,
  });
  const response = await productApiClient.get('/api/v1/products', { params: queryParams });
  const data = response.data;
  const list = Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : [];
  return list.map(normalizeProduct);
};

export const findProducts = async (params = {}) => {
  return getProducts({
    keyword: params.keyword ?? params.product_name,
    categoryId: params.categoryId ?? (params.product_category ? Number(params.product_category) : undefined),
    brandId: params.brandId ?? (params.product_brand ? Number(params.product_brand) : undefined),
    status: params.status ?? params.product_status,
    page: params.page ?? 0,
    sizePerPage: params.sizePerPage ?? 100,
  });
};

export const getProductById = async (id) => {
  const response = await productApiClient.get(`/api/v1/products/${id}`);
  return normalizeProduct(response.data);
};

export const createProduct = async (data) => {
  const rawVariants = Array.isArray(data.variants) ? data.variants : [];
  const payload = {
    name: (data.name ?? data.ten_san_pham ?? '').trim(),
    slug: data.slug || undefined,
    brandId: Number(data.brandId ?? data.ma_thuong_hieu),
    categoryId: Number(data.categoryId ?? data.ma_danh_muc),
    description: data.description ?? data.mo_ta ?? '',
    basePrice: Number(data.basePrice ?? data.gia_goc ?? 0),
    thumbnailUrl: data.thumbnailUrl ?? data.hinh_anh_dai_dien ?? '',
    variants: rawVariants.map((v, idx) => mapVariantInput(v, idx)),
  };
  const response = await productApiClient.post('/api/v1/products', payload);
  return normalizeProduct(response.data);
};

export const updateProduct = async (id, data) => {
  const payload = {
    name: (data.name ?? data.ten_san_pham ?? '').trim(),
    brandId: data.brandId ?? (data.ma_thuong_hieu ? Number(data.ma_thuong_hieu) : undefined),
    categoryId: data.categoryId ?? (data.ma_danh_muc ? Number(data.ma_danh_muc) : undefined),
    description: data.description ?? data.mo_ta,
    basePrice: data.basePrice ?? (data.gia_goc != null ? Number(data.gia_goc) : undefined),
    thumbnailUrl: data.thumbnailUrl ?? data.hinh_anh_dai_dien,
    status: data.status ?? data.trang_thai,
  };
  const response = await productApiClient.put(`/api/v1/products/${id}`, payload);
  return normalizeProduct(response.data);
};

export const deleteProduct = async (id) => {
  const response = await productApiClient.delete(`/api/v1/products/${id}`);
  return response.data;
};

// Variants
export const createVariant = async (data) => {
  const productId = Number(data.productId ?? data.ma_san_pham);
  const payload = mapVariantInput(data, 0);
  const response = await productApiClient.post(`/api/v1/products/${productId}/variants`, payload);
  return normalizeVariant(response.data);
};

export const updateVariant = async (variantId, data) => {
  const productId = Number(data.productId ?? data.ma_san_pham);
  const payload = {
    sku: data.sku || undefined,
    size: String(data.size ?? data.kich_co ?? '').trim() || undefined,
    color: String(data.color ?? data.mau_sac ?? '').trim() || undefined,
    priceOverride:
      data.priceOverride != null && Number(data.priceOverride) > 0
        ? Number(data.priceOverride)
        : undefined,
    stockQuantity:
      data.stockQuantity != null || data.so_luong_kho != null || data.stock != null
        ? Number.parseInt(data.stockQuantity ?? data.so_luong_kho ?? data.stock, 10)
        : undefined,
  };
  const response = await productApiClient.put(
    `/api/v1/products/${productId}/variants/${variantId}`,
    payload
  );
  return normalizeVariant(response.data);
};

export const deleteVariant = async (variantId, productId) => {
  const response = await productApiClient.delete(
    `/api/v1/products/${Number(productId)}/variants/${Number(variantId)}`
  );
  return response.data;
};

export const updateVariantStock = async (variantId, stockQuantity) => {
  const response = await productApiClient.patch(`/api/v1/variants/${variantId}/stock`, {
    stockQuantity: Number.parseInt(stockQuantity, 10) || 0,
  });
  return normalizeVariant(response.data);
};

// Categories
export const getCategories = async () => {
  const response = await productApiClient.get('/api/v1/categories');
  const list = Array.isArray(response.data) ? response.data : [];
  return list.map(normalizeCategory);
};

export const createCategory = async (data) => {
  const payload = {
    name: (data.name ?? data.ten_danh_muc ?? '').trim(),
    description: data.description ?? data.mo_ta ?? null,
  };
  const response = await productApiClient.post('/api/v1/categories', payload);
  return normalizeCategory(response.data);
};

export const updateCategory = async (id, data) => {
  const payload = {
    name: (data.name ?? data.ten_danh_muc ?? '').trim(),
    description: data.description ?? data.mo_ta ?? null,
  };
  const response = await productApiClient.put(`/api/v1/categories/${id}`, payload);
  return normalizeCategory(response.data);
};

export const deleteCategory = async (id) => {
  const response = await productApiClient.delete(`/api/v1/categories/${id}`);
  return response.data;
};

// Brands
export const getBrands = async () => {
  const response = await productApiClient.get('/api/v1/brands');
  const list = Array.isArray(response.data) ? response.data : [];
  return list.map(normalizeBrand);
};
