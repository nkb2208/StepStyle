package com.stepstyle.catalog.repository.spec;

import com.stepstyle.catalog.entity.Product;
import com.stepstyle.catalog.entity.ProductMetrics;
import com.stepstyle.catalog.entity.ProductStatus;
import com.stepstyle.catalog.entity.ProductVariant;
import jakarta.persistence.criteria.*;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

public class ProductSpecification {

    public record ProductSearchCriteria(
            String keyword,
            Long brandId,
            Long categoryId,
            String size,
            String color,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            Boolean inStockOnly,
            Double minRating
    ) {}

    public static Specification<Product> filterBy(ProductSearchCriteria criteria) {
        return filterBy(criteria, null);
    }

    public static Specification<Product> filterBy(ProductSearchCriteria criteria, String sortBy) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            predicates.add(cb.equal(root.get("status"), ProductStatus.ACTIVE));

            if (criteria != null) {
                if (criteria.keyword() != null && !criteria.keyword().isBlank()) {
                    String searchPattern = "%" + criteria.keyword().trim().toLowerCase() + "%";
                    Predicate nameMatch = cb.like(cb.lower(root.get("name")), searchPattern);
                    Predicate descMatch = cb.like(cb.lower(root.get("description")), searchPattern);
                    predicates.add(cb.or(nameMatch, descMatch));
                }

                if (criteria.brandId() != null) {
                    predicates.add(cb.equal(root.get("brand").get("id"), criteria.brandId()));
                }

                if (criteria.categoryId() != null) {
                    predicates.add(cb.equal(root.get("category").get("id"), criteria.categoryId()));
                }

                if (criteria.minRating() != null && criteria.minRating() > 0) {
                    Join<Product, ProductMetrics> metricsJoin = root.join("metrics", JoinType.LEFT);
                    predicates.add(cb.greaterThanOrEqualTo(metricsJoin.get("avgRating"), criteria.minRating()));
                }

                boolean hasVariantFilter = (criteria.size() != null && !criteria.size().isBlank())
                        || (criteria.color() != null && !criteria.color().isBlank())
                        || (criteria.inStockOnly() != null && criteria.inStockOnly())
                        || criteria.minPrice() != null
                        || criteria.maxPrice() != null;

                if (hasVariantFilter) {
                    Subquery<Long> variantSubquery = query.subquery(Long.class);
                    Root<ProductVariant> variantRoot = variantSubquery.from(ProductVariant.class);

                    variantSubquery.select(variantRoot.get("product").get("id"));

                    List<Predicate> variantPredicates = new ArrayList<>();

                    if (criteria.size() != null && !criteria.size().isBlank()) {
                        variantPredicates.add(cb.equal(
                                cb.lower(variantRoot.get("size")),
                                criteria.size().trim().toLowerCase()
                        ));
                    }

                    if (criteria.color() != null && !criteria.color().isBlank()) {
                        variantPredicates.add(cb.like(
                                cb.lower(variantRoot.get("color")),
                                "%" + criteria.color().trim().toLowerCase() + "%"
                        ));
                    }

                    if (criteria.inStockOnly() != null && criteria.inStockOnly()) {
                        variantPredicates.add(cb.greaterThan(variantRoot.get("stockQuantity"), 0));
                    }

                    if (criteria.minPrice() != null || criteria.maxPrice() != null) {
                        Expression<BigDecimal> effectivePrice = cb.coalesce(
                                variantRoot.get("priceOverride"),
                                variantRoot.get("product").get("basePrice")
                        );

                        if (criteria.minPrice() != null) {
                            variantPredicates.add(cb.greaterThanOrEqualTo(effectivePrice, criteria.minPrice()));
                        }
                        if (criteria.maxPrice() != null) {
                            variantPredicates.add(cb.lessThanOrEqualTo(effectivePrice, criteria.maxPrice()));
                        }
                    }

                    variantSubquery.where(cb.and(variantPredicates.toArray(new Predicate[0])));
                    predicates.add(root.get("id").in(variantSubquery));
                }
            }

            // Apply effective price ordering only on entity fetch queries (skip count queries)
            if (sortBy != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                String normalizedSort = sortBy.trim().toLowerCase();
                if ("price,asc".equals(normalizedSort) || "price,desc".equals(normalizedSort)) {
                    Subquery<BigDecimal> minPriceSub = query.subquery(BigDecimal.class);
                    Root<ProductVariant> pvRoot = minPriceSub.from(ProductVariant.class);
                    Join<ProductVariant, Product> pvProduct = pvRoot.join("product");
                    minPriceSub.select(cb.min(cb.coalesce(pvRoot.get("priceOverride"), pvProduct.get("basePrice"))));
                    minPriceSub.where(cb.equal(pvProduct.get("id"), root.get("id")));
                    minPriceSub.groupBy(pvProduct.get("id"), pvProduct.get("basePrice"));
                    Expression<BigDecimal> effectivePriceExpr = cb.coalesce(minPriceSub, root.get("basePrice"));
                    query.orderBy("price,asc".equals(normalizedSort)
                            ? cb.asc(effectivePriceExpr)
                            : cb.desc(effectivePriceExpr));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    public static Specification<Product> filterForAdmin(String keyword, Long categoryId, Long brandId, ProductStatus status) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            } else {
                predicates.add(cb.notEqual(root.get("status"), ProductStatus.DELETED));
            }

            if (keyword != null && !keyword.isBlank()) {
                String searchPattern = "%" + keyword.trim().toLowerCase() + "%";
                Predicate nameMatch = cb.like(cb.lower(root.get("name")), searchPattern);
                Predicate descMatch = cb.like(cb.lower(root.get("description")), searchPattern);
                predicates.add(cb.or(nameMatch, descMatch));
            }

            if (categoryId != null) {
                predicates.add(cb.equal(root.get("category").get("id"), categoryId));
            }

            if (brandId != null) {
                predicates.add(cb.equal(root.get("brand").get("id"), brandId));
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
