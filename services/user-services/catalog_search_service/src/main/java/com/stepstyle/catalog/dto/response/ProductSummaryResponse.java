package com.stepstyle.catalog.dto.response;

import com.stepstyle.catalog.entity.ProductStatus;
import java.math.BigDecimal;
import java.util.List;

public record ProductSummaryResponse(
        Long id,
        String name,
        String slug,
        Long brandId,
        String brandName,
        Long categoryId,
        String categoryName,
        BigDecimal basePrice,
        BigDecimal effectivePrice,
        String thumbnailUrl,
        ProductStatus status,
        Double avgRating,
        Long reviewCount,
        Long soldCount,
        Double rankingScore,
        boolean inStock,
        List<VariantResponse> variants
) {}
