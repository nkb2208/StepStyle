import { Link } from 'react-router-dom';

function Footer(){
    return(
        <footer className='bg-slate-900'>
            <div className='max-w-7xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 text-white gap-8'>
                <div className='col-span-1 flex items-start lg:justify-center'>
                    <div>
                        <Link to='/home' className='flex items-center gap-3'>
                            {/* Logo */}
                            <div className="flex items-center justify-center rounded-xl bg-orange-400 w-10 h-10 shrink-0">
                                <p className="text-white text-2xl font-bold">S</p>
                            </div>
                            {/* Project name */}
                            <p className="text-white text-2xl sm:text-3xl font-bold">Step<span className="text-orange-400">Style</span></p>
                        </Link>

                        <p className='mt-4 text-xs text-slate-300 leading-relaxed'>Thương hiệu giày dép hàng đầu Việt Nam<br/> với hơn 10 năm kinh nghiệm.</p>
                    </div>
                </div>

                <div className='col-span-1 flex items-start lg:justify-center'>
                    <div>
                        <p className='font-bold text-base'>Danh mục giày</p>
                        <div className='mt-3 flex flex-col space-y-1.5 text-sm text-slate-300'>
                            <Link to='/products?categoryId=1' className='hover:text-orange-400 transition'>Sneakers</Link>
                            <Link to='/products?categoryId=2' className='hover:text-orange-400 transition'>Running</Link>
                            <Link to='/products?categoryId=3' className='hover:text-orange-400 transition'>Basketball</Link>
                            <Link to='/products?categoryId=4' className='hover:text-orange-400 transition'>Lifestyle</Link>
                        </div>
                    </div>
                </div>

                <div className='col-span-1 flex items-start lg:justify-center'>
                    <div>
                        <p className='font-bold text-base'>Hỗ trợ</p>
                        <div className='mt-3 flex flex-col space-y-1.5 text-sm text-slate-300'>
                            <Link to='/products' className='hover:text-orange-400 transition'>Tìm kiếm & lọc giày</Link>
                            <Link to='/order' className='hover:text-orange-400 transition'>Theo dõi đơn hàng</Link>
                            <Link to='/after-sales' className='hover:text-orange-400 transition'>Đổi trả & hậu mãi</Link>
                        </div>
                    </div>
                </div>

                <div className='col-span-1 flex items-start lg:justify-center'>
                    <div>
                        <p className='font-bold text-base'>Liên hệ</p>
                        <div className='mt-3 space-y-1.5 text-sm text-slate-300'>
                            <p>123 Lê Lợi, Q1, TP.HCM</p>
                            <p>1800-STEPSTYLE</p>
                            <p>hello@stepstyle.vn</p>
                        </div>
                    </div>
                </div>
            </div>

            <div className='border-t border-gray-700 px-4 py-5 flex items-center justify-center text-center text-gray-400 text-xs'>
                © {new Date().getFullYear()} StepStyle. Tất cả quyền được bảo lưu.
            </div>
        </footer>
    );
}

export default Footer;
