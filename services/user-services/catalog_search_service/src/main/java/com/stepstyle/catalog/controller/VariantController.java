package com.stepstyle.catalog.controller;

import com.stepstyle.catalog.config.SecurityUtils;
import com.stepstyle.catalog.dto.request.CreateVariantRequest;
import com.stepstyle.catalog.dto.request.UpdateStockRequest;
import com.stepstyle.catalog.dto.request.UpdateVariantRequest;
import com.stepstyle.catalog.dto.response.VariantResponse;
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
@RequestMapping("/api/v1")
@Tag(name = "Product Variant Management", description = "Endpoints for managing shoe variants (size, color, stock, price)")
public class VariantController {

    private final ProductService productService;

    public VariantController(ProductService productService) {
        this.productService = productService;
    }

    @PostMapping("/products/{id}/variants")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Add a new variant to an existing product (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<VariantResponse>> addVariant(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody CreateVariantRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        VariantResponse response = productService.addVariant(id, request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Variant added successfully", response));
    }

    @PutMapping("/products/{id}/variants/{variantId}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Update an existing product variant (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<VariantResponse>> updateVariant(
            @PathVariable Long id,
            @PathVariable Long variantId,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody UpdateVariantRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        VariantResponse response = productService.updateVariant(id, variantId, request);
        return ResponseEntity.ok(ApiResponse.success("Variant updated successfully", response));
    }

    @DeleteMapping("/products/{id}/variants/{variantId}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Delete a product variant (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<Void>> deleteVariant(
            @PathVariable Long id,
            @PathVariable Long variantId,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        productService.deleteVariant(id, variantId);
        return ResponseEntity.ok(ApiResponse.success("Variant deleted successfully", null));
    }

    @PatchMapping("/variants/{variantId}/stock")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Directly update stock quantity of a variant (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<VariantResponse>> updateVariantStock(
            @PathVariable Long variantId,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody UpdateStockRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        VariantResponse response = productService.updateVariantStock(variantId, request.stockQuantity());
        return ResponseEntity.ok(ApiResponse.success("Variant stock updated successfully", response));
    }
}
