package com.stepstyle.catalog.controller;

import com.stepstyle.catalog.config.SecurityUtils;
import com.stepstyle.catalog.dto.request.CreateProductRequest;
import com.stepstyle.catalog.dto.request.UpdateProductRequest;
import com.stepstyle.catalog.dto.response.PageResponse;
import com.stepstyle.catalog.dto.response.ProductResponse;
import com.stepstyle.catalog.entity.ProductStatus;
import com.stepstyle.catalog.exception.ApiResponse;
import com.stepstyle.catalog.service.ProductService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/products")
@Tag(name = "Product Management", description = "Endpoints for listing, creating, updating, viewing, and deleting shoe products")
public class ProductController {

    private final ProductService productService;

    public ProductController(ProductService productService) {
        this.productService = productService;
    }

    @GetMapping
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "List all products including INACTIVE for Admin/Seller (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<PageResponse<ProductResponse>>> getAllProductsForAdmin(
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Long brandId,
            @RequestParam(required = false) ProductStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int sizePerPage) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        PageResponse<ProductResponse> response = productService.getAdminProducts(
                keyword, categoryId, brandId, status, page, sizePerPage);
        return ResponseEntity.ok(ApiResponse.success("Products retrieved successfully", response));
    }

    @PostMapping
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Create a new product with variants (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<ProductResponse>> createProduct(
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody CreateProductRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        ProductResponse response = productService.createProduct(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Product created successfully", response));
    }

    @PutMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Update an existing product (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<ProductResponse>> updateProduct(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody UpdateProductRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        ProductResponse response = productService.updateProduct(id, request);
        return ResponseEntity.ok(ApiResponse.success("Product updated successfully", response));
    }

    @DeleteMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Soft delete a product (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<Void>> softDeleteProduct(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        productService.softDeleteProduct(id);
        return ResponseEntity.ok(ApiResponse.success("Product deleted successfully", null));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get detailed product information with variants and metrics (Public for ACTIVE; Admin/Seller sees INACTIVE)")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductDetail(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(hidden = true) @RequestHeader(value = "X-User-Role", required = false) String userRole) {
        boolean includeInactive = SecurityUtils.isSellerOrAdmin(authorization, userRole);
        ProductResponse response = productService.getProductDetail(id, includeInactive);
        return ResponseEntity.ok(ApiResponse.success(response));
    }
}
