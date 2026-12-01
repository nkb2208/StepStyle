import NavBar from "../layouts/NavBar";
import AllProduct from "../pages/products/AllProduct";
import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import Footer from "../layouts/Footer";
import {
    searchPublicProducts,
    getPublicCategories,
    getPublicBrands,
    getEffectivePrice,
} from "../services/storefrontProductService";

const SHOE_SIZES = ["38", "39", "40", "41", "42", "43", "44"];
const COLOR_OPTIONS = [
    { label: "Trắng", value: "White" },
    { label: "Đen", value: "Black" },
    { label: "Đỏ", value: "Red" },
    { label: "Xanh dương", value: "Blue" },
    { label: "Xanh lá", value: "Green" },
    { label: "Tím", value: "Purple" },
    { label: "Bạc", value: "Silver" },
    { label: "Vàng", value: "Gold" },
];
const DEFAULT_MAX_PRICE = 10000000;

function ProductPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialCategory = searchParams.get("category") || "all";

    const [selectedCategory, setSelectedCategory] = useState(initialCategory);
    const [selectedBrand, setSelectedBrand] = useState("all");
    const [selectedSize, setSelectedSize] = useState("");
    const [selectedColor, setSelectedColor] = useState("");
    const [inStockOnly, setInStockOnly] = useState(false);

    const [categories, setCategories] = useState([]);
    const [brands, setBrands] = useState([]);
    const [products, setProducts] = useState([]);
    const [totalElements, setTotalElements] = useState(0);

    const [searchTerm, setSearchTerm] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [sortBy, setSortBy] = useState("rankingScore,desc");
    const [highestProductPrice, setHighestProductPrice] = useState(DEFAULT_MAX_PRICE);
    const [maxPrice, setMaxPrice] = useState(DEFAULT_MAX_PRICE);
    const [debouncedMaxPrice, setDebouncedMaxPrice] = useState(DEFAULT_MAX_PRICE);
    const [loading, setLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        const catFromUrl = searchParams.get("category") || "all";
        setSelectedCategory(catFromUrl);
    }, [searchParams]);

    // Debounce keyword search
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm.trim());
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    // Debounce max price slider
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedMaxPrice(maxPrice);
        }, 250);
        return () => clearTimeout(timer);
    }, [maxPrice]);

    // Load filter metadata (categories & brands)
    useEffect(() => {
        let active = true;
        const loadMetadata = async () => {
            try {
                const [catData, brandData] = await Promise.all([
                    getPublicCategories(),
                    getPublicBrands(),
                ]);
                if (!active) return;
                setCategories(catData);
                setBrands(brandData);
            } catch (error) {
                console.error("Lỗi tải danh mục/thương hiệu:", error);
            }
        };
        loadMetadata();
        return () => {
            active = false;
        };
    }, []);

    // Query backend /api/v1/products/search whenever filters or sort change
    useEffect(() => {
        let active = true;
        const fetchProducts = async () => {
            try {
                setLoading(true);
                setErrorMessage("");

                const params = {
                    page: 0,
                    sizePerPage: 100,
                    sortBy,
                };
                if (debouncedSearch) params.keyword = debouncedSearch;
                if (selectedCategory !== "all") params.categoryId = Number(selectedCategory);
                if (selectedBrand !== "all") params.brandId = Number(selectedBrand);
                if (selectedSize) params.size = selectedSize;
                if (selectedColor) params.color = selectedColor;
                if (inStockOnly) params.inStockOnly = true;
                if (debouncedMaxPrice < highestProductPrice) {
                    params.maxPrice = debouncedMaxPrice;
                }

                const result = await searchPublicProducts(params);
                if (!active) return;

                setProducts(result.items);
                setTotalElements(result.totalElements);

                if (
                    result.items.length > 0 &&
                    highestProductPrice === DEFAULT_MAX_PRICE &&
                    debouncedMaxPrice === DEFAULT_MAX_PRICE
                ) {
                    const highest = Math.max(
                        ...result.items.map((p) => getEffectivePrice(p)),
                        DEFAULT_MAX_PRICE
                    );
                    if (highest > DEFAULT_MAX_PRICE) {
                        setHighestProductPrice(highest);
                        setMaxPrice(highest);
                        setDebouncedMaxPrice(highest);
                    }
                }
            } catch (error) {
                console.error("Lỗi tải danh sách sản phẩm:", error);
                if (active) {
                    setErrorMessage("Không thể kết nối tới Catalog Service (8083). Vui lòng kiểm tra backend.");
                    setProducts([]);
                    setTotalElements(0);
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
        debouncedSearch,
        selectedCategory,
        selectedBrand,
        selectedSize,
        selectedColor,
        inStockOnly,
        debouncedMaxPrice,
        highestProductPrice,
        sortBy,
    ]);

    const handleSelectCategory = (catValue) => {
        setSelectedCategory(catValue);
        if (catValue === "all") {
            const next = new URLSearchParams(searchParams);
            next.delete("category");
            setSearchParams(next);
        } else {
            setSearchParams({ category: String(catValue) });
        }
    };

    const handleResetFilters = () => {
        setSelectedCategory("all");
        setSelectedBrand("all");
        setSelectedSize("");
        setSelectedColor("");
        setInStockOnly(false);
        setSearchTerm("");
        setDebouncedSearch("");
        setMaxPrice(highestProductPrice);
        setDebouncedMaxPrice(highestProductPrice);
        setSortBy("rankingScore,desc");
        const next = new URLSearchParams(searchParams);
        next.delete("category");
        setSearchParams(next);
    };

    const selectedCategoryName =
        selectedCategory === "all"
            ? "Tất cả sản phẩm"
            : categories.find((c) => String(c.ma_danh_muc) === String(selectedCategory))?.ten_danh_muc ||
              "Tất cả sản phẩm";

    const activeFilterChips = useMemo(() => {
        const chips = [];
        if (selectedCategory !== "all") {
            chips.push({
                key: "category",
                label: `Danh mục: ${selectedCategoryName}`,
                onRemove: () => handleSelectCategory("all"),
            });
        }
        if (selectedBrand !== "all") {
            const bName = brands.find((b) => String(b.id) === String(selectedBrand))?.name || selectedBrand;
            chips.push({
                key: "brand",
                label: `Thương hiệu: ${bName}`,
                onRemove: () => setSelectedBrand("all"),
            });
        }
        if (selectedSize) {
            chips.push({
                key: "size",
                label: `Size: ${selectedSize}`,
                onRemove: () => setSelectedSize(""),
            });
        }
        if (selectedColor) {
            const cLabel = COLOR_OPTIONS.find((c) => c.value === selectedColor)?.label || selectedColor;
            chips.push({
                key: "color",
                label: `Màu: ${cLabel}`,
                onRemove: () => setSelectedColor(""),
            });
        }
        if (inStockOnly) {
            chips.push({
                key: "inStock",
                label: "Chỉ còn hàng",
                onRemove: () => setInStockOnly(false),
            });
        }
        if (maxPrice < highestProductPrice) {
            chips.push({
                key: "price",
                label: `Đến ${maxPrice.toLocaleString("vi-VN")}đ`,
                onRemove: () => {
                    setMaxPrice(highestProductPrice);
                    setDebouncedMaxPrice(highestProductPrice);
                },
            });
        }
        if (debouncedSearch) {
            chips.push({
                key: "keyword",
                label: `Từ khóa: "${debouncedSearch}"`,
                onRemove: () => {
                    setSearchTerm("");
                    setDebouncedSearch("");
                },
            });
        }
        return chips;
    }, [
        selectedCategory,
        selectedCategoryName,
        selectedBrand,
        brands,
        selectedSize,
        selectedColor,
        inStockOnly,
        maxPrice,
        highestProductPrice,
        debouncedSearch,
    ]);

    return (
        <div className="bg-gray-100 min-h-screen flex flex-col">
            <div className="bg-white">
                <NavBar />
            </div>

            <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-10 py-6 sm:py-10 flex-1">
                <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                        <p className="text-2xl sm:text-3xl font-bold">{selectedCategoryName}</p>
                        <p className="text-sm text-gray-500 mt-0.5">
                            <span>{totalElements}</span> sản phẩm
                        </p>
                    </div>
                    {activeFilterChips.length > 0 && (
                        <button
                            type="button"
                            onClick={handleResetFilters}
                            className="text-xs sm:text-sm font-semibold text-orange-500 hover:text-orange-600 underline cursor-pointer"
                        >
                            Xóa tất cả bộ lọc
                        </button>
                    )}
                </div>

                <div className="flex flex-col lg:flex-row gap-6 mt-6">
                    {/* Sidebar Filters */}
                    <div className="w-full lg:w-64 shrink-0">
                        <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-xs space-y-5">
                            {/* Categories */}
                            <div>
                                <p className="text-base font-bold">Danh mục</p>
                                <div className="mt-3 flex flex-wrap lg:flex-col gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleSelectCategory("all")}
                                        className={
                                            selectedCategory === "all"
                                                ? "flex items-center justify-start transition duration-300 px-3 py-2 bg-orange-400 text-white text-sm font-bold rounded-xl cursor-pointer"
                                                : "flex items-center justify-start px-3 py-2 text-sm font-bold rounded-xl bg-gray-50 lg:bg-transparent hover:bg-gray-100 cursor-pointer"
                                        }
                                    >
                                        Tất cả
                                    </button>

                                    {categories.map((cat) => {
                                        const active = String(selectedCategory) === String(cat.ma_danh_muc);
                                        return (
                                            <button
                                                type="button"
                                                key={cat.ma_danh_muc}
                                                onClick={() => handleSelectCategory(String(cat.ma_danh_muc))}
                                                className={
                                                    active
                                                        ? "flex items-center justify-start transition duration-300 px-3 py-2 bg-orange-400 text-white text-sm font-bold rounded-xl cursor-pointer"
                                                        : "flex items-center justify-start px-3 py-2 text-sm font-bold rounded-xl bg-gray-50 lg:bg-transparent hover:bg-gray-100 cursor-pointer"
                                                }
                                            >
                                                {cat.ten_danh_muc}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Brands */}
                            {brands.length > 0 && (
                                <div className="border-t border-gray-100 pt-4">
                                    <p className="text-base font-bold">Thương hiệu</p>
                                    <div className="mt-2.5 flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedBrand("all")}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                selectedBrand === "all"
                                                    ? "bg-orange-400 text-white border-orange-400"
                                                    : "bg-gray-50 text-gray-700 border-gray-200 hover:border-orange-300"
                                            }`}
                                        >
                                            Tất cả
                                        </button>
                                        {brands.map((brand) => {
                                            const active = String(selectedBrand) === String(brand.id);
                                            return (
                                                <button
                                                    type="button"
                                                    key={brand.id}
                                                    onClick={() => setSelectedBrand(String(brand.id))}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                        active
                                                            ? "bg-orange-400 text-white border-orange-400"
                                                            : "bg-gray-50 text-gray-700 border-gray-200 hover:border-orange-300"
                                                    }`}
                                                >
                                                    {brand.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Shoe Size */}
                            <div className="border-t border-gray-100 pt-4">
                                <p className="text-base font-bold">Kích cỡ (Size)</p>
                                <div className="mt-2.5 grid grid-cols-4 gap-2">
                                    {SHOE_SIZES.map((sz) => {
                                        const active = selectedSize === sz;
                                        return (
                                            <button
                                                type="button"
                                                key={sz}
                                                onClick={() => setSelectedSize(active ? "" : sz)}
                                                className={`py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                    active
                                                        ? "bg-orange-400 text-white border-orange-400"
                                                        : "bg-gray-50 text-gray-700 border-gray-200 hover:border-orange-300"
                                                }`}
                                            >
                                                {sz}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Color */}
                            <div className="border-t border-gray-100 pt-4">
                                <p className="text-base font-bold">Màu sắc</p>
                                <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    {COLOR_OPTIONS.map((c) => {
                                        const active = selectedColor === c.value;
                                        return (
                                            <button
                                                type="button"
                                                key={c.value}
                                                onClick={() => setSelectedColor(active ? "" : c.value)}
                                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                                    active
                                                        ? "bg-orange-400 text-white border-orange-400"
                                                        : "bg-gray-50 text-gray-700 border-gray-200 hover:border-orange-300"
                                                }`}
                                            >
                                                {c.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Price range */}
                            <div className="border-t border-gray-100 pt-4">
                                <p className="text-base font-bold">Giá tối đa</p>
                                <div className="mt-2">
                                    <input
                                        type="range"
                                        min={0}
                                        max={highestProductPrice}
                                        step={100000}
                                        value={maxPrice}
                                        onChange={(e) => setMaxPrice(Number(e.target.value))}
                                        className="w-full accent-orange-400 cursor-pointer"
                                    />
                                    <p className="text-xs text-gray-600 mt-1 font-medium">
                                        Đến {maxPrice.toLocaleString("vi-VN")}đ
                                    </p>
                                </div>
                            </div>

                            {/* In stock only */}
                            <div className="border-t border-gray-100 pt-4">
                                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={inStockOnly}
                                        onChange={(e) => setInStockOnly(e.target.checked)}
                                        className="w-4 h-4 accent-orange-400 rounded cursor-pointer"
                                    />
                                    <span className="text-sm font-semibold text-gray-700">
                                        Chỉ hiện sản phẩm còn hàng
                                    </span>
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* Search, Sort & Product Grid */}
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                            <form className="flex-1" onSubmit={(e) => e.preventDefault()}>
                                <div className="flex items-center">
                                    <div className="rounded-l-xl border-t border-b border-l border-gray-300 px-3 py-2.5 bg-white text-gray-500">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="11" cy="11" r="8"></circle>
                                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                        </svg>
                                    </div>
                                    <input
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full px-3 py-2 text-sm sm:text-base border-gray-300 rounded-r-xl border-r border-b border-t bg-white outline-none focus:border-orange-400"
                                        type="text"
                                        placeholder="Tìm kiếm giày..."
                                    />
                                </div>
                            </form>
                            <div className="w-full sm:w-52 shrink-0">
                                <select
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                    className="bg-white rounded-xl border-orange-400 border px-3 py-2 text-sm sm:text-base w-full outline-none"
                                >
                                    <option value="rankingScore,desc">Phổ biến nhất</option>
                                    <option value="price,asc">Giá tăng dần</option>
                                    <option value="price,desc">Giá giảm dần</option>
                                    <option value="createdAt,desc">Mới nhất</option>
                                </select>
                            </div>
                        </div>

                        {activeFilterChips.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-3">
                                {activeFilterChips.map((chip) => (
                                    <span
                                        key={chip.key}
                                        className="inline-flex items-center gap-1.5 bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-xs font-semibold"
                                    >
                                        {chip.label}
                                        <button
                                            type="button"
                                            onClick={chip.onRemove}
                                            className="hover:text-orange-900 font-bold cursor-pointer"
                                            aria-label={`Xóa ${chip.label}`}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}

                        {errorMessage && (
                            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm font-medium">
                                {errorMessage}
                            </div>
                        )}

                        <div>
                            <AllProduct products={products} loading={loading} />
                        </div>
                    </div>
                </div>
            </div>

            <Footer />
        </div>
    );
}

export default ProductPage;
