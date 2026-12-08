import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Footer from '../layouts/Footer';
import NavBar from '../layouts/NavBar';
import AllProduct from './products/AllProduct';
import {
    getPublicProducts,
    getPublicCategories,
    getEffectivePrice,
    getDefaultVariant,
    FALLBACK_PRODUCT_IMAGE,
} from '../services/storefrontProductService';
import { getPublicSettings } from '../services/storefrontSettingsService';

const CATEGORY_IMAGES = [
  'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=800&fit=crop&auto=format',
  'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=800&fit=crop&auto=format',
  'https://images.unsplash.com/photo-1552346154-21d32810aba3?w=800&fit=crop&auto=format',
  'https://images.unsplash.com/photo-1608231387042-66d1773070a5?w=800&fit=crop&auto=format',
];

function HomePage() {
    const navigate = useNavigate();
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [freeShipThreshold, setFreeShipThreshold] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        const loadStorefront = async () => {
            try {
                const [prodData, catData, settingsData] = await Promise.all([
                    getPublicProducts(),
                    getPublicCategories(),
                    getPublicSettings().catch(() => null),
                ]);
                if (!active) return;
                setProducts(prodData);
                setCategories(catData);
                if (settingsData?.free_shipping_threshold !== undefined) {
                    setFreeShipThreshold(Number(settingsData.free_shipping_threshold));
                }
            } catch (error) {
                console.error('Lỗi tải dữ liệu trang chủ:', error);
            } finally {
                if (active) setLoading(false);
            }
        };
        loadStorefront();
        return () => {
            active = false;
        };
    }, []);

    const handleOpenDetail = (productId) => {
        navigate(`/detail/${productId}`);
    };
    loadStorefront();
    return () => {
      active = false;
    };
  }, []);

    const featuredProducts = products.slice(0, 10);
    const bestSellerProducts = products.length > 5 ? products.slice(5, 15) : products;

      <div className='mt-6 sm:mt-10 flex-1'>
        {/* Hero */}
        <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10'>
          <div className='w-fit px-3 py-1 rounded-xl flex items-center justify-center bg-orange-100 text-red-500 font-bold text-xs'>
            <p>Bộ sưu tập StepStyle</p>
          </div>

            {/* Body */}
            <div className="mt-6 sm:mt-10">
                {/* New Product / Hero */}
                <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10'>
                    <div className='w-fit px-3 py-1 rounded-xl flex items-center justify-center bg-orange-100 text-red-500 font-bold text-xs'>
                        <p>Bộ sưu tập mới {new Date().getFullYear()}</p>
                    </div>

              <p className='mt-5 sm:mt-8 text-sm sm:text-base text-gray-500 leading-relaxed'>
                Khám phá bộ sưu tập giày thể thao chính hãng đa dạng size, màu sắc, dễ dàng lọc tìm theo nhu cầu và thanh toán COD an toàn.
              </p>

              <div className='mt-6 sm:mt-8 flex flex-wrap items-center gap-3'>
                <Link
                  to='/products'
                  className='flex-1 sm:flex-none text-center hover:bg-orange-500 bg-orange-400 py-3.5 px-6 text-sm sm:text-base text-white font-bold rounded-xl transition'
                >
                  Mua sắm ngay
                </Link>
                <Link
                  to='/products?sortBy=soldCount%2Cdesc'
                  className='flex-1 sm:flex-none text-center hover:border-gray-500 border border-gray-300 py-3.5 px-6 text-sm sm:text-base font-bold rounded-xl transition'
                >
                  Xem bán chạy nhất
                </Link>
              </div>

              <div className='mt-8 grid grid-cols-3 sm:flex items-center gap-3 sm:gap-6'>
                <div className='border-r pr-3 sm:pr-5 text-center sm:text-left'>
                  <p className='text-xl sm:text-2xl font-bold'>10K+</p>
                  <p className='text-xs text-gray-500'>Khách hàng</p>
                </div>

                <div className='bg-gray-50 mt-10'>
                    {/* List Categories */}
                    <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-10'>
                        <p className='text-xl sm:text-2xl font-bold'>Khám phá theo danh mục</p>
                        <div className='grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 mt-4 gap-3'>
                            {categories.map((cat, idx) => (
                                <div
                                    key={cat.ma_danh_muc}
                                    onClick={() => navigate(`/products?category=${cat.ma_danh_muc}`)}
                                    style={{ backgroundImage: `url(${CATEGORY_IMAGES[idx % CATEGORY_IMAGES.length]})` }}
                                    className='hover:cursor-pointer sm:hover:scale-105 transition duration-300 relative rounded-xl col-span-1 bg-cover bg-center flex items-end justify-start p-4 sm:p-5 h-32 sm:h-40 overflow-hidden'
                                >
                                    <div className="absolute hover:bg-black/20 transition duration-300 inset-0 bg-black/40 z-0"></div>
                                    <div className='relative z-10'>
                                        <p className='text-lg sm:text-2xl font-bold text-white'>{cat.ten_danh_muc}</p>
                                        <p className='text-xs text-gray-200 line-clamp-1'>{cat.mo_ta || 'Khám phá ngay'}</p>
                                    </div>
                                </div>
                            ))}
                            {!loading && categories.length === 0 && (
                                <p className='col-span-full text-sm text-gray-500'>Chưa có danh mục nào trong hệ thống.</p>
                            )}
                        </div>
                    </div>

                    {/* Hot Product */}
                    <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10'>
                        <div className="w-full flex items-center justify-between gap-2">
                            <p className='text-xl sm:text-2xl font-bold'>Nổi bật</p>
                            <Link className='text-sm sm:text-base font-bold text-orange-400 hover:underline underline-offset-1 whitespace-nowrap' to='/products'>Xem tất cả</Link>
                        </div>

                        <div className='gap-3 sm:gap-4 mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'>
                            {loading ? (
                                <p className='col-span-full text-center text-gray-500 py-8'>Đang tải sản phẩm...</p>
                            ) : featuredProducts.length === 0 ? (
                                <p className='col-span-full text-center text-gray-500 py-8'>Chưa có sản phẩm nào.</p>
                            ) : (
                                featuredProducts.map((product) => (
                                    <ProductCard
                                        key={`featured-${product.ma_san_pham}`}
                                        product={product}
                                        onOpenDetail={handleOpenDetail}
                                        onQuickAdd={handleQuickAdd}
                                    />
                                ))
                            )}
                        </div>
                    </div>

                    {/* VIP Offer */}
                    <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10'>
                        <div className='p-6 sm:p-10 bg-orange-400 text-white rounded-2xl'>
                            <p className='font-bold text-sm sm:text-base'>Đặc quyền thành viên</p>

                            <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-3 sm:mt-4'>
                                <p className='text-2xl sm:text-3xl font-bold leading-snug'>
                                    Nâng hạng VIP để nhận ưu đãi <br className='hidden sm:inline' />
                                    giảm đến 15% & miễn phí vận chuyển
                                </p>
                                <button
                                    type='button'
                                    onClick={() => navigate('/profile')}
                                    className='w-full sm:w-auto bg-white text-orange-400 py-3 px-6 rounded-xl font-bold cursor-pointer hover:bg-orange-50 transition'
                                >
                                    Xem gói VIP
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Best Seller */}
                    <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10'>
                        <div className="w-full flex items-center justify-between gap-2">
                            <p className='text-xl sm:text-2xl font-bold'>Bán chạy nhất</p>
                            <Link className='text-sm sm:text-base font-bold text-orange-400 hover:underline underline-offset-1 whitespace-nowrap' to='/products'>Xem tất cả</Link>
                        </div>

                        <div className='gap-3 sm:gap-4 mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'>
                            {loading ? (
                                <p className='col-span-full text-center text-gray-500 py-8'>Đang tải sản phẩm...</p>
                            ) : bestSellerProducts.length === 0 ? (
                                <p className='col-span-full text-center text-gray-500 py-8'>Chưa có sản phẩm nào.</p>
                            ) : (
                                bestSellerProducts.map((product) => (
                                    <ProductCard
                                        key={`best-${product.ma_san_pham}`}
                                        product={product}
                                        onOpenDetail={handleOpenDetail}
                                        onQuickAdd={handleQuickAdd}
                                    />
                                ))
                            )}
                        </div>
                    </div>

                    {/* Store guarantees */}
                    <div className='bg-white'>
                        <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'>
                            <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <rect x="1" y="3" width="15" height="13"></rect>
                                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                                    <circle cx="5.5" cy="18.5" r="2.5"></circle>
                                    <circle cx="18.5" cy="18.5" r="2.5"></circle>
                                </svg>
                                <div>
                                    <p className='font-bold text-sm sm:text-base'>Miễn phí vận chuyển</p>
                                    <p className='text-xs text-gray-500'>
                                        {freeShipThreshold && freeShipThreshold > 0
                                            ? `Cho đơn từ ${formatVnd(freeShipThreshold)}`
                                            : 'Ưu đãi dành cho thành viên VIP'}
                                    </p>
                                </div>
                            </div>

                            <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                                </svg>
                                <div>
                                    <p className='font-bold text-sm sm:text-base'>Đổi trả dễ dàng</p>
                                    <p className='text-xs text-gray-500'>30 ngày không điều kiện</p>
                                </div>
                            </div>

                            <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12"></polyline>
                                </svg>
                                <div>
                                    <p className='font-bold text-sm sm:text-base'>Hàng chính hãng</p>
                                    <p className='text-xs text-gray-500'>100% xác thực</p>
                                </div>
                            </div>

                            <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                                    <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
                                </svg>
                                <div>
                                    <p className='font-bold text-sm sm:text-base'>Thanh toán an toàn</p>
                                    <p className='text-xs text-gray-500'>Mã hóa SSL</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className='text-center sm:text-left'>
                  <p className='text-xl sm:text-2xl font-bold'>100%</p>
                  <p className='text-xs text-gray-500'>Chính hãng</p>
                </div>
              </div>
            </div>

            <div className='w-full lg:w-1/2'>
              <img
                className='rounded-2xl sm:rounded-3xl w-full h-64 sm:h-96 lg:h-auto object-cover'
                src='https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&fit=crop&auto=format'
                alt='StepStyle Hero'
              />
            </div>
          </div>
        </div>

        <div className='bg-gray-50 mt-10'>
          {/* Danh mục sản phẩm từ catalog_search_service */}
          <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-10'>
            <p className='text-xl sm:text-2xl font-bold'>Khám phá theo danh mục</p>
            <div className='grid grid-cols-2 sm:grid-cols-4 mt-4 gap-3'>
              {categories.map((cat, idx) => (
                <div
                  key={cat.id}
                  onClick={() => navigate(`/products?categoryId=${cat.id}`)}
                  style={{ backgroundImage: `url(${CATEGORY_IMAGES[idx % CATEGORY_IMAGES.length]})` }}
                  className='hover:cursor-pointer sm:hover:scale-105 transition duration-300 relative rounded-xl col-span-1 bg-cover bg-center flex items-end justify-start p-4 sm:p-5 h-32 sm:h-40 overflow-hidden'
                >
                  <div className='absolute hover:bg-black/20 transition duration-300 inset-0 bg-black/40 z-0' />
                  <div className='relative z-10'>
                    <p className='text-lg sm:text-2xl font-bold text-white'>{cat.name}</p>
                    <p className='text-xs text-gray-200'>Xem tất cả mẫu →</p>
                  </div>
                </div>
              ))}
              {!loading && categories.length === 0 && (
                <p className='col-span-full text-sm text-gray-500'>
                  Chưa có danh mục nào trong hệ thống.
                </p>
              )}
            </div>
          </div>

          {/* Sản phẩm ưu tiên theo điểm đánh giá + lượt đánh giá + lượt mua (rankingScore) */}
          <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10'>
            <div className='w-full flex items-end justify-between gap-2'>
              <div>
                <p className='text-xl sm:text-2xl font-bold text-gray-900'>
                  Được quan tâm & đánh giá tốt nhất
                </p>
                <p className='text-xs sm:text-sm text-gray-500 mt-0.5'>
                  Tự động xếp hạng theo số sao, lượt đánh giá và số lượng đã bán
                </p>
              </div>
              <Link
                className='text-sm sm:text-base font-bold text-orange-400 hover:underline underline-offset-1 whitespace-nowrap'
                to='/products'
              >
                Xem tất cả →
              </Link>
            </div>

            <AllProduct
              products={rankedProducts}
              loading={loading}
              detailsById={detailsById}
              highlightTopCount={3}
              gridClassName='gap-3 sm:gap-4 mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
            />
          </div>

          {/* Cam kết cửa hàng */}
          <div className='bg-white'>
            <div className='max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'>
              <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
                  <rect x='1' y='3' width='15' height='13' />
                  <polygon points='16 8 20 8 23 11 23 16 16 16 16 8' />
                  <circle cx='5.5' cy='18.5' r='2.5' />
                  <circle cx='18.5' cy='18.5' r='2.5' />
                </svg>
                <div>
                  <p className='font-bold text-sm sm:text-base'>Miễn phí vận chuyển</p>
                  <p className='text-xs text-gray-500'>Cho đơn từ 3.000.000đ</p>
                </div>
              </div>

              <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
                  <path d='M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67' />
                </svg>
                <div>
                  <p className='font-bold text-sm sm:text-base'>Đổi trả dễ dàng</p>
                  <p className='text-xs text-gray-500'>30 ngày không điều kiện</p>
                </div>
              </div>

              <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
                  <polyline points='20 6 9 17 4 12' />
                </svg>
                <div>
                  <p className='font-bold text-sm sm:text-base'>Hàng chính hãng</p>
                  <p className='text-xs text-gray-500'>100% xác thực</p>
                </div>
              </div>

              <div className='col-span-1 flex items-center justify-start sm:justify-center gap-3'>
                <svg className='w-8 h-8 shrink-0 text-orange-500' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24' fill='currentColor'>
                  <path d='M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z' />
                </svg>
                <div>
                  <p className='font-bold text-sm sm:text-base'>Thanh toán COD an toàn</p>
                  <p className='text-xs text-gray-500'>Kiểm tra hàng khi nhận</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}

export default HomePage;
