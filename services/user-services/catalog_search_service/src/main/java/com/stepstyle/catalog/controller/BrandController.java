package com.stepstyle.catalog.controller;

import com.stepstyle.catalog.config.SecurityUtils;
import com.stepstyle.catalog.dto.request.BrandRequest;
import com.stepstyle.catalog.dto.response.BrandResponse;
import com.stepstyle.catalog.exception.ApiResponse;
import com.stepstyle.catalog.service.CatalogMetadataService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/brands")
@Tag(name = "Brand Management", description = "Public listing and Admin/Seller CRUD for shoe brands")
public class BrandController {

    private final CatalogMetadataService metadataService;

    public BrandController(CatalogMetadataService metadataService) {
        this.metadataService = metadataService;
    }

    @GetMapping
    @Operation(summary = "List all shoe brands (Public)")
    public ResponseEntity<ApiResponse<List<BrandResponse>>> getAllBrands() {
        return ResponseEntity.ok(ApiResponse.success(metadataService.getAllBrands()));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get brand by ID (Public)")
    public ResponseEntity<ApiResponse<BrandResponse>> getBrandById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success(metadataService.getBrandById(id)));
    }

    @PostMapping
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Create a brand (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<BrandResponse>> createBrand(
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody BrandRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        BrandResponse created = metadataService.createBrand(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Brand created successfully", created));
    }

    @PutMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Update a brand (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<BrandResponse>> updateBrand(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody BrandRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        return ResponseEntity.ok(ApiResponse.success("Brand updated successfully",
                metadataService.updateBrand(id, request)));
    }

    @DeleteMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Delete a brand (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<Void>> deleteBrand(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        metadataService.deleteBrand(id);
        return ResponseEntity.ok(ApiResponse.success("Brand deleted successfully", null));
    }
}
