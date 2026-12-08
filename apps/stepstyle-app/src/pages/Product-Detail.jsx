import { useCallback, useEffect, useMemo, useState } from "react";
import Footer from "../layouts/Footer";
import NavBar from "../layouts/NavBar";
import { Link, useNavigate, useParams } from "react-router-dom";
import AllProduct from "./products/AllProduct";
import StarRating from "../components/aftersales/StarRating";
import ConfirmModal from "../components/aftersales/ConfirmModal";
import { isCustomerLoggedIn, quickAddToCart, showToast } from "../utils/cartHelper";
import { getMyOrders } from "../services/orderApiService";
import {
    FALLBACK_SHOE_IMAGE,
    getCatalogProductById,
    searchCatalogProducts,
} from "../services/catalogService";
import {
    afterSalesErrorMessage,
    deleteReview,
    formatDateTimeVN,
    getCurrentUserDisplayName,
    getProductReviewSummary,
    listReviews,
    readAfterSalesContext,
    saveAfterSalesContext,
    updateReview,
} from "../services/afterSalesService";

const EMPTY_REVIEW_SUMMARY = {
    avg_rating: 0,
    review_count: 0,
    rating_breakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
};

function ProDuctDetail() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [product, setProduct] = useState(null);
    const [relatedProducts, setRelatedProducts] = useState([]);
    const [fetching, setFetching] = useState(true);
    const [notFound, setNotFound] = useState(false);

    const [selectedColor, setSelectedColor] = useState("");
    const [selectedSize, setSelectedSize] = useState("");
    const [quantity, setQuantity] = useState(1);
    const [loading, setLoading] = useState(false);

    // ── After-Sales Feedback (đánh giá sản phẩm từ after-sales-service) ──
    const currentDisplayName = useMemo(() => getCurrentUserDisplayName(), []);
    const [currentUserId, setCurrentUserId] = useState(() => readAfterSalesContext().userId);
    const [reviewSummary, setReviewSummary] = useState(EMPTY_REVIEW_SUMMARY);
    const [reviews, setReviews] = useState([]);
    const [reviewsLoading, setReviewsLoading] = useState(false);
    const [reviewsError, setReviewsError] = useState("");
    const [reviewSearch, setReviewSearch] = useState("");
    const [reviewSort, setReviewSort] = useState("newest");
    const [reviewStarFilter, setReviewStarFilter] = useState("");
    const [editingReviewId, setEditingReviewId] = useState(null);
    const [editStars, setEditStars] = useState(5);
    const [editContent, setEditContent] = useState("");
    const [savingReview, setSavingReview] = useState(false);
    const [pendingDeleteReviewId, setPendingDeleteReviewId] = useState(null);

    // Tự động nhận diện tài khoản đang đăng nhập (ngầm) để hỗ trợ sửa/xóa đánh giá của chính chủ
    useEffect(() => {
        if (!isCustomerLoggedIn() || currentUserId) return;
        let active = true;
        getMyOrders()
            .then((res) => {
                if (!active) return;
                const list = Array.isArray(res?.data) ? res.data : [];
                const uid = list[0]?.ma_nguoi_dung ? Number(list[0].ma_nguoi_dung) : null;
                if (uid) {
                    setCurrentUserId(uid);
                    saveAfterSalesContext({ userId: uid, orders: list });
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [currentUserId]);

    const loadProductReviews = useCallback(async (productId, starValue = "") => {
        if (!productId) return;
        setReviewsLoading(true);
        setReviewsError("");
        try {
            const [summaryData, listData] = await Promise.all([
                getProductReviewSummary(productId),
                listReviews({
                    ma_san_pham: productId,
                    ...(starValue ? { so_sao: Number(starValue) } : {}),
                }),
            ]);
            setReviewSummary(summaryData || EMPTY_REVIEW_SUMMARY);
            setReviews(Array.isArray(listData) ? listData : []);
        } catch (err) {
            setReviewsError(afterSalesErrorMessage(err));
        } finally {
            setReviewsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (product?.id) {
            loadProductReviews(product.id, reviewStarFilter);
        }
    }, [product?.id, reviewStarFilter, loadProductReviews]);

    const visibleReviews = useMemo(() => {
        const q = reviewSearch.trim().toLowerCase();
        const filtered = q
            ? reviews.filter((r) => String(r.noi_dung || "").toLowerCase().includes(q))
            : [...reviews];

        if (reviewSort === "highest") {
            filtered.sort((a, b) => Number(b.so_sao) - Number(a.so_sao) || Number(b.ma_danh_gia) - Number(a.ma_danh_gia));
        } else if (reviewSort === "lowest") {
            filtered.sort((a, b) => Number(a.so_sao) - Number(b.so_sao) || Number(b.ma_danh_gia) - Number(a.ma_danh_gia));
        } else {
            filtered.sort((a, b) => Number(b.ma_danh_gia) - Number(a.ma_danh_gia));
        }
        return filtered;
    }, [reviews, reviewSearch, reviewSort]);

    const startEditReview = (review) => {
        setEditingReviewId(review.ma_danh_gia);
        setEditStars(Number(review.so_sao) || 5);
        setEditContent(review.noi_dung || "");
    };

    const handleSaveInlineReview = async (reviewId) => {
        if (!currentUserId) return;
        setSavingReview(true);
        try {
            await updateReview(
                reviewId,
                { so_sao: editStars, noi_dung: editContent.trim() || null },
                currentUserId
            );
            setEditingReviewId(null);
            showToast("Đã cập nhật đánh giá thành công");
            await loadProductReviews(product.id, reviewStarFilter);
        } catch (err) {
            showToast(afterSalesErrorMessage(err).split("\n")[0], "error");
        } finally {
            setSavingReview(false);
        }
    };

    const handleDeleteInlineReview = (reviewId) => {
        if (!currentUserId || !reviewId) return;
        setPendingDeleteReviewId(reviewId);
    };

    const executeDeleteInlineReview = async () => {
        if (!currentUserId || !pendingDeleteReviewId) return;
        const reviewId = pendingDeleteReviewId;
        setSavingReview(true);
        try {
            await deleteReview(reviewId, currentUserId);
            if (editingReviewId === reviewId) setEditingReviewId(null);
            showToast("Đã xóa đánh giá");
            await loadProductReviews(product.id, reviewStarFilter);
        } catch (err) {
            showToast(afterSalesErrorMessage(err).split("\n")[0], "error");
        } finally {
            setSavingReview(false);
            setPendingDeleteReviewId(null);
        }
    };

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
        let active = true;

        const loadProduct = async () => {
            try {
                setFetching(true);
                setNotFound(false);

                let targetId = id;
                if (!targetId) {
                    const topPage = await searchCatalogProducts({
                        page: 0,
                        sizePerPage: 1,
                        sortBy: "rankingScore,desc",
                    });
                    targetId = topPage.content?.[0]?.id;
                }

                if (!targetId) {
                    if (active) {
                        setNotFound(true);
                        setProduct(null);
                    }
                    return;
                }

                const current = await getCatalogProductById(targetId);
                if (!active) return;

                if (!current) {
                    setNotFound(true);
                    setProduct(null);
                    return;
                }

                setProduct(current);
                setQuantity(1);

                const loadedVariants = current.variants || [];
                const firstAvail =
                    loadedVariants.find((v) => Number(v.stockQuantity || 0) > 0) ||
                    loadedVariants[0];
                setSelectedColor(firstAvail?.color || "");
                setSelectedSize(firstAvail?.size || "");

                // Sản phẩm liên quan cùng danh mục, ưu tiên điểm xếp hạng cao
                try {
                    const relatedPage = await searchCatalogProducts({
                        categoryId: current.categoryId,
                        page: 0,
                        sizePerPage: 5,
                        sortBy: "rankingScore,desc",
                    });
                    if (active) {
                        const sameCat = (relatedPage.content || [])
                            .filter((p) => Number(p.id) !== Number(current.id))
                            .slice(0, 4);
                        setRelatedProducts(sameCat);
                    }
                } catch {
                    if (active) setRelatedProducts([]);
                }
            } catch (error) {
                console.error("Lỗi tải chi tiết sản phẩm từ catalog_search_service:", error);
                if (active) setNotFound(true);
            } finally {
                if (active) setFetching(false);
            }
        };

        loadProduct();
        return () => {
            active = false;
        };
    }, [id]);

    const variants = useMemo(() => product?.variants || [], [product]);

    const colors = useMemo(() => {
        return [...new Set(variants.map((v) => v.color).filter(Boolean))];
    }, [variants]);

    const variantsForColor = useMemo(() => {
        return selectedColor
            ? variants.filter((v) => v.color === selectedColor)
            : variants;
    }, [variants, selectedColor]);

    const selectedVariant = useMemo(() => {
        if (variants.length === 0) return null;
        return (
            variants.find(
                (v) =>
                    (!selectedColor || v.color === selectedColor) &&
                    (!selectedSize || String(v.size) === String(selectedSize))
            ) ||
            variants.find((v) => v.color === selectedColor) ||
            variants[0]
        );
    }, [variants, selectedColor, selectedSize]);

    const handleSelectColor = (colorVal) => {
        setSelectedColor(colorVal);
        const matchingVariants = variants.filter((v) => v.color === colorVal);
        const stillValid = matchingVariants.some(
            (v) => String(v.size) === String(selectedSize)
        );
        if (!stillValid && matchingVariants.length > 0) {
            const avail =
                matchingVariants.find((v) => Number(v.stockQuantity || 0) > 0) ||
                matchingVariants[0];
            setSelectedSize(avail.size || "");
        }
        setQuantity(1);
    };

    const maxStock = selectedVariant ? Number(selectedVariant.stockQuantity || 0) : 0;

    const handleIncreaseQuantity = () => {
        setQuantity((prev) => (maxStock > 0 ? Math.min(prev + 1, maxStock) : prev + 1));
    };

    const handleReduceQuantity = () => {
        setQuantity((prev) => (prev <= 1 ? 1 : prev - 1));
    };

    const effectivePrice = Number(selectedVariant?.priceOverride || product?.basePrice || 0);
    const displayImage = product?.thumbnailUrl || FALLBACK_SHOE_IMAGE;
    const soldCount = Number(product?.metrics?.soldCount ?? 0);
    const displayReviewCount =
        reviewSummary.review_count > 0
            ? Number(reviewSummary.review_count)
            : Number(product?.metrics?.reviewCount ?? 0);
    const displayAvgRating =
        reviewSummary.review_count > 0
            ? Number(reviewSummary.avg_rating || 0)
            : Number(product?.metrics?.avgRating ?? 0);

    const handleAddToCart = async () => {
        if (!product) return false;
        if (!selectedVariant) {
            showToast("Sản phẩm hiện chưa có biến thể để đặt mua!", "error");
            return false;
        }
        if (maxStock <= 0) {
            showToast("Biến thể này hiện đã hết hàng!", "error");
            return false;
        }

        try {
            setLoading(true);
            const result = await quickAddToCart(
                {
                    ma_san_pham: Number(product.id),
                    ma_bien_the: Number(selectedVariant.id),
                    ten_san_pham: product.name,
                    thuong_hieu: product.brandName || product.categoryName || "StepStyle",
                    don_gia: effectivePrice,
                    kich_co: String(selectedVariant.size || ""),
                    mau_sac: selectedVariant.color || "",
                    hinh_anh: displayImage,
                },
                quantity
            );
            return Boolean(result);
        } catch (error) {
            console.error("Lỗi thêm giỏ hàng:", error);
            showToast("Có lỗi xảy ra!", "error");
            return false;
        } finally {
            setLoading(false);
        }
    };

    const handleBuyNow = async () => {
        const ok = await handleAddToCart();
        if (ok) navigate("/cart");
    };

    return (
        <div className="flex flex-col min-h-screen bg-gray-100">
            <div>
                <NavBar />
            </div>

            {/* Body */}
            <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-10 py-6 sm:py-10 flex-1">
                {fetching ? (
                    <div className="py-20 text-center text-gray-500">
                        Đang tải thông tin sản phẩm...
                    </div>
                ) : notFound || !product ? (
                    <div className="py-20 px-4 text-center bg-white rounded-2xl">
                        <p className="text-xl font-bold text-gray-800">Không tìm thấy sản phẩm</p>
                        <Link
                            to="/products"
                            className="inline-block mt-4 px-5 py-2.5 bg-orange-500 text-white rounded-xl font-bold"
                        >
                            Quay lại danh sách sản phẩm
                        </Link>
                    </div>
                ) : (
                    <>
                        <p className="text-xs sm:text-sm text-gray-500 break-words">
                            <Link to="/home" className="hover:underline">Trang chủ</Link> /{" "}
                            <Link to="/products" className="hover:underline">Sản phẩm</Link> /{" "}
                            {product.categoryId && product.categoryName && (
                                <>
                                    <Link
                                        to={`/products?categoryId=${product.categoryId}`}
                                        className="hover:underline"
                                    >
                                        {product.categoryName}
                                    </Link>{" "}
                                    /{" "}
                                </>
                            )}
                            <span className="text-black font-medium">{product.name}</span>
                        </p>

                        <div className="mt-4 flex flex-col lg:flex-row gap-6 bg-white p-4 sm:p-6 rounded-2xl">
                            <div className="w-full lg:w-1/2">
                                <img
                                    className="rounded-xl w-full h-72 sm:h-96 lg:h-[460px] object-cover bg-gray-100"
                                    src={displayImage}
                                    alt={product.name}
                                    onError={(e) => {
                                        e.currentTarget.src = FALLBACK_SHOE_IMAGE;
                                    }}
                                />
                            </div>

                            <div className="w-full lg:w-1/2 lg:px-5">
                                {/* Brand & Category */}
                                <div className="flex flex-wrap items-center gap-2">
                                    {product.brandName && (
                                        <Link
                                            to={product.brandId ? `/products?brandId=${product.brandId}` : "/products"}
                                            className="px-3 py-1 bg-orange-50 text-orange-600 rounded-xl font-bold text-xs sm:text-sm hover:bg-orange-100 transition"
                                        >
                                            {product.brandName}
                                        </Link>
                                    )}
                                    <Link
                                        to={product.categoryId ? `/products?categoryId=${product.categoryId}` : "/products"}
                                        className="px-3 py-1 bg-blue-50 text-blue-600 rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-100 transition"
                                    >
                                        {product.categoryName || "StepStyle"}
                                    </Link>
                                    {selectedVariant?.sku && (
                                        <span className="text-xs text-gray-400 font-mono">
                                            SKU: {selectedVariant.sku}
                                        </span>
                                    )}
                                </div>

                                {/* Product name */}
                                <h1 className="text-2xl sm:text-3xl font-bold mt-3 sm:mt-4 text-gray-900">
                                    {product.name}
                                </h1>

                                {/* Rating & Sold count (catalog metrics + after-sales-service) */}
                                <div className="flex flex-wrap items-center gap-2.5 mt-2">
                                    <StarRating value={displayAvgRating} size={18} />
                                    <p className="text-sm text-gray-600">
                                        {displayReviewCount > 0 ? (
                                            <>
                                                <span className="font-bold text-black">
                                                    {displayAvgRating.toFixed(1)}
                                                </span>{" "}
                                                ({displayReviewCount} đánh giá)
                                            </>
                                        ) : (
                                            <span className="font-semibold text-gray-500">Chưa có đánh giá</span>
                                        )}
                                    </p>
                                    <span className="text-gray-300">•</span>
                                    <p className="text-sm text-gray-600">
                                        Đã bán <span className="font-bold text-gray-900">{soldCount}</span>
                                    </p>
                                    <span className="text-gray-300">•</span>
                                    <p className="text-sm text-gray-500">{variants.length} phiên bản</p>
                                </div>

                                {/* Price */}
                                <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-4">
                                    <p className="text-2xl sm:text-4xl font-bold text-orange-500">
                                        {effectivePrice.toLocaleString("vi-VN")}đ
                                    </p>
                                    {selectedVariant?.priceOverride &&
                                        Number(selectedVariant.priceOverride) !== Number(product.basePrice) && (
                                            <span className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 font-semibold">
                                                Giá gốc từ {Number(product.basePrice || 0).toLocaleString("vi-VN")}đ
                                            </span>
                                        )}
                                </div>

                                {/* Color */}
                                <div className="mt-5">
                                    <p className="font-bold text-sm sm:text-base">
                                        Màu sắc:
                                        <span className="ml-2 text-orange-500">
                                            {selectedColor || "Chưa có màu"}
                                        </span>
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2 sm:gap-3 items-center">
                                        {colors.length === 0 ? (
                                            <span className="text-sm text-gray-400">Chưa có biến thể màu</span>
                                        ) : (
                                            colors.map((c) => (
                                                <button
                                                    key={c}
                                                    type="button"
                                                    onClick={() => handleSelectColor(c)}
                                                    className={
                                                        selectedColor === c
                                                            ? "border border-orange-500 rounded-xl bg-orange-500 px-3.5 py-2 text-sm sm:text-base text-white font-bold cursor-pointer"
                                                            : "font-bold border border-gray-300 rounded-xl px-3.5 py-2 text-sm sm:text-base hover:border-orange-400 cursor-pointer"
                                                    }
                                                >
                                                    {c}
                                                </button>
                                            ))
                                        )}
                                    </div>
                                </div>

                                {/* Size */}
                                <div className="mt-5">
                                    <p className="font-bold text-sm sm:text-base">
                                        Size:
                                        <span className="ml-2 text-orange-500">
                                            {selectedSize || "Chưa có size"}
                                        </span>
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2 sm:gap-3 items-center">
                                        {variantsForColor.length === 0 ? (
                                            <span className="text-sm text-gray-400">Chưa có biến thể size</span>
                                        ) : (
                                            variantsForColor.map((v) => {
                                                const vStock = Number(v.stockQuantity || 0);
                                                const isOut = vStock <= 0;
                                                const isActive = String(selectedSize) === String(v.size);
                                                return (
                                                    <button
                                                        key={v.id || `${v.color}-${v.size}`}
                                                        type="button"
                                                        disabled={isOut}
                                                        onClick={() => {
                                                            setSelectedSize(v.size);
                                                            setQuantity(1);
                                                        }}
                                                        title={isOut ? "Hết hàng" : `Còn ${vStock} đôi`}
                                                        className={
                                                            isOut
                                                                ? "font-bold border border-gray-200 bg-gray-100 text-gray-400 line-through rounded-xl px-3.5 py-2 text-sm sm:text-base cursor-not-allowed"
                                                                : isActive
                                                                ? "border border-orange-500 rounded-xl bg-orange-500 px-3.5 py-2 text-sm sm:text-base text-white font-bold cursor-pointer"
                                                                : "font-bold border border-gray-300 rounded-xl px-3.5 py-2 text-sm sm:text-base hover:border-orange-400 cursor-pointer"
                                                        }
                                                    >
                                                        {v.size}
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>

                                    {/* Quantity */}
                                    <div className="mt-5 flex flex-wrap items-center gap-3">
                                        <p className="font-bold text-sm sm:text-base">Số lượng:</p>

                                        <div className="w-28 flex items-center gap-2 border border-gray-300 rounded-md p-2 font-bold">
                                            <button type="button" onClick={handleReduceQuantity} className="border-r w-1/4 cursor-pointer">-</button>
                                            <p className="flex items-center justify-center w-2/4">{quantity}</p>
                                            <button type="button" onClick={handleIncreaseQuantity} className="border-l w-1/4 cursor-pointer">+</button>
                                        </div>

                                        <p className={`text-sm font-medium ${maxStock > 0 ? "text-emerald-600" : "text-red-500"}`}>
                                            {selectedVariant
                                                ? maxStock > 0
                                                    ? `Còn ${maxStock} sản phẩm`
                                                    : "Hết hàng"
                                                : "Chưa có biến thể"}
                                        </p>
                                    </div>

                                    {/* Btn add to cart and purchase */}
                                    <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                        <button
                                            type="button"
                                            onClick={handleAddToCart}
                                            disabled={loading || !selectedVariant || maxStock <= 0}
                                            className="w-full sm:w-1/2 bg-orange-500 rounded-xl hover:bg-orange-600 text-white font-bold text-base sm:text-lg py-3.5 px-4 disabled:opacity-50 cursor-pointer"
                                        >
                                            Thêm vào giỏ hàng
                                        </button>

                                        <button
                                            type="button"
                                            onClick={handleBuyNow}
                                            disabled={loading || !selectedVariant || maxStock <= 0}
                                            className="w-full sm:w-1/2 text-orange-500 border border-orange-500 font-bold text-base sm:text-lg py-3.5 px-4 rounded-xl hover:bg-orange-50 disabled:opacity-50 cursor-pointer"
                                        >
                                            Mua ngay
                                        </button>
                                    </div>
                                </div>

                                {/* Description */}
                                <div className="mt-6 border-t pt-4">
                                    <p className="font-bold mb-1">Mô tả sản phẩm</p>
                                    <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                                        {product.description || "Chưa có mô tả chi tiết cho sản phẩm này."}
                                    </p>
                                </div>
                            </div>
                        </div>
                        
                        {/* Rating (tích hợp trực tiếp after-sales-service) */}
                        <div className="mt-4 bg-white p-5 sm:p-6 rounded-2xl">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                                <div>
                                    <p className="text-xl sm:text-2xl font-bold text-gray-900">Đánh giá sản phẩm</p>
                                    <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                                        Đánh giá đã xác minh từ khách hàng mua hàng thành công
                                    </p>
                                </div>
                                <Link
                                    to={`/rating?productId=${product.id}`}
                                    className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 hover:bg-orange-100 text-xs sm:text-sm font-bold transition w-fit"
                                >
                                    Viết đánh giá sản phẩm →
                                </Link>
                            </div>

                            {/* Tổng quan điểm & phân bổ 5 -> 1 sao */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 rounded-xl bg-orange-50/40 border border-orange-100 mb-5">
                                <div className="md:col-span-4 flex flex-col items-center justify-center text-center md:border-r md:border-orange-200/80 md:pr-5">
                                    <p className="text-4xl font-extrabold text-orange-500">
                                        {reviewSummary.review_count > 0
                                            ? Number(reviewSummary.avg_rating).toFixed(1)
                                            : "0.0"}
                                        <span className="text-lg font-semibold text-gray-400"> / 5</span>
                                    </p>
                                    <StarRating value={reviewSummary.avg_rating} size={22} className="mt-1.5" />
                                    <p className="text-xs sm:text-sm text-gray-600 mt-1.5">
                                        {reviewSummary.review_count} đánh giá
                                    </p>
                                </div>

                                <div className="md:col-span-8 space-y-2">
                                    {[5, 4, 3, 2, 1].map((star) => {
                                        const count = Number(reviewSummary.rating_breakdown?.[String(star)] || 0);
                                        const total = Number(reviewSummary.review_count || 0);
                                        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                                        const active = reviewStarFilter === String(star);

                                        return (
                                            <button
                                                key={star}
                                                type="button"
                                                onClick={() => setReviewStarFilter(active ? "" : String(star))}
                                                className={`w-full flex items-center gap-3 px-2 py-1 rounded-lg cursor-pointer transition ${
                                                    active ? "bg-orange-100/80 ring-1 ring-orange-300" : "hover:bg-white/70"
                                                }`}
                                            >
                                                <span className="text-xs font-bold text-gray-700 w-10 text-left shrink-0">
                                                    {star} sao
                                                </span>
                                                <div className="flex-1 bg-gray-200 rounded-full h-2 overflow-hidden">
                                                    <div
                                                        className="bg-orange-400 h-2 rounded-full transition-all"
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                                <span className="text-xs font-semibold text-gray-600 w-16 text-right shrink-0">
                                                    {pct}% ({count})
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Bộ lọc tìm kiếm, sắp xếp & số sao */}
                            <div className="border-b border-gray-200 pb-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                <form className="flex-1" onSubmit={(e) => e.preventDefault()}>
                                    <div className="flex items-center">
                                        <div className="rounded-l-xl border-t border-b border-l border-gray-300 px-3 py-2.5 bg-white text-gray-500">
                                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <circle cx="11" cy="11" r="8"></circle>
                                                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                            </svg>
                                        </div>
                                        <input
                                            value={reviewSearch}
                                            onChange={(e) => setReviewSearch(e.target.value)}
                                            className="w-full px-3 py-2 text-sm border-gray-300 rounded-r-xl border-r border-b border-t bg-white outline-none focus:border-orange-400"
                                            type="text"
                                            placeholder="Tìm theo nội dung nhận xét..."
                                        />
                                    </div>
                                </form>

                                <div className="w-full sm:w-48 shrink-0">
                                    <select
                                        value={reviewSort}
                                        onChange={(e) => setReviewSort(e.target.value)}
                                        className="bg-white rounded-xl border border-gray-300 px-3 py-2 text-sm w-full outline-none focus:border-orange-400"
                                    >
                                        <option value="newest">Mới nhất</option>
                                        <option value="highest">Đánh giá tốt nhất</option>
                                        <option value="lowest">Đánh giá tệ nhất</option>
                                    </select>
                                </div>

                                <div className="w-full sm:w-44 shrink-0">
                                    <select
                                        value={reviewStarFilter}
                                        onChange={(e) => setReviewStarFilter(e.target.value)}
                                        className="bg-white rounded-xl border border-gray-300 px-3 py-2 text-sm w-full outline-none focus:border-orange-400"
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

                            {/* Danh sách đánh giá thực tế */}
                            <div className="mt-4">
                                {reviewsLoading ? (
                                    <p className="py-8 text-center text-sm text-gray-500">Đang tải đánh giá...</p>
                                ) : reviewsError ? (
                                    <div className="py-6 text-center text-sm text-red-500 space-y-2">
                                        <p>{reviewsError}</p>
                                        <button
                                            type="button"
                                            onClick={() => loadProductReviews(product.id, reviewStarFilter)}
                                            className="cursor-pointer underline font-semibold text-orange-500"
                                        >
                                            Thử lại
                                        </button>
                                    </div>
                                ) : visibleReviews.length === 0 ? (
                                    <p className="py-8 text-center text-sm text-gray-500">
                                        {reviewStarFilter || reviewSearch.trim()
                                            ? "Không tìm thấy đánh giá nào phù hợp với bộ lọc."
                                            : "Sản phẩm này chưa có đánh giá nào."}
                                    </p>
                                ) : (
                                    <div className="divide-y divide-gray-100">
                                        {visibleReviews.map((rev) => {
                                            const isMine =
                                                currentUserId &&
                                                Number(rev.ma_nguoi_dung) === Number(currentUserId);
                                            const isEditing = editingReviewId === rev.ma_danh_gia;
                                            const wasEdited =
                                                rev.ngay_cap_nhat &&
                                                rev.ngay_tao &&
                                                rev.ngay_cap_nhat !== rev.ngay_tao;

                                            return (
                                                <div key={rev.ma_danh_gia} className="py-4 space-y-2">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <StarRating value={rev.so_sao} size={16} />
                                                            <span className="text-xs sm:text-sm font-bold text-gray-900">
                                                                {isMine ? currentDisplayName : "Khách hàng đã mua hàng"}
                                                            </span>
                                                            {isMine && (
                                                                <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-600 text-[11px] font-bold">
                                                                    Của bạn
                                                                </span>
                                                            )}
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                                                                ✓ Đã mua hàng
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-3">
                                                            <span className="text-xs text-gray-400">
                                                                {formatDateTimeVN(rev.ngay_tao)}
                                                                {wasEdited ? " (đã chỉnh sửa)" : ""}
                                                            </span>
                                                            {isMine && !isEditing && (
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => startEditReview(rev)}
                                                                        className="cursor-pointer text-xs font-bold text-orange-500 hover:underline"
                                                                    >
                                                                        Sửa
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingReview}
                                                                        onClick={() => handleDeleteInlineReview(rev.ma_danh_gia)}
                                                                        className="cursor-pointer text-xs font-bold text-red-500 hover:underline disabled:opacity-50"
                                                                    >
                                                                        Xóa
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {isEditing ? (
                                                        <div className="mt-2 p-3.5 rounded-xl bg-gray-50 border border-orange-200 space-y-3">
                                                            <StarRating
                                                                value={editStars}
                                                                interactive
                                                                onChange={setEditStars}
                                                                size={22}
                                                                showLabel
                                                            />
                                                            <textarea
                                                                rows={3}
                                                                value={editContent}
                                                                onChange={(e) => setEditContent(e.target.value)}
                                                                className="w-full p-2.5 text-sm border border-gray-300 rounded-xl bg-white outline-none focus:border-orange-400"
                                                                placeholder="Nội dung đánh giá..."
                                                            />
                                                            <div className="flex justify-end gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setEditingReviewId(null)}
                                                                    className="cursor-pointer px-3.5 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 bg-white"
                                                                >
                                                                    Hủy
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={savingReview}
                                                                    onClick={() => handleSaveInlineReview(rev.ma_danh_gia)}
                                                                    className="cursor-pointer px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold disabled:opacity-50"
                                                                >
                                                                    {savingReview ? "Đang lưu..." : "Lưu thay đổi"}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                                                            {rev.noi_dung || (
                                                                <span className="italic text-gray-400">
                                                                    Khách hàng không để lại nhận xét chi tiết.
                                                                </span>
                                                            )}
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>

                        {relatedProducts.length > 0 && (
                            <div className="mt-8">
                                <p className="text-xl sm:text-2xl font-bold mb-2">Sản phẩm liên quan</p>
                                <div>
                                    <AllProduct products={relatedProducts} loading={false} />
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            <ConfirmModal
                open={Boolean(pendingDeleteReviewId)}
                title="Xác nhận xóa đánh giá"
                description="Bạn chắc chắn muốn xóa đánh giá này? Hành động này không thể hoàn tác."
                confirmLabel="Xóa đánh giá"
                tone="danger"
                loading={savingReview}
                onConfirm={executeDeleteInlineReview}
                onCancel={() => setPendingDeleteReviewId(null)}
            />

            <div className="mt-auto">
                <Footer />
            </div>
        </div>
    );
}

export default ProDuctDetail;
