package com.stepstyle.catalog.controller;

import com.stepstyle.catalog.config.SecurityUtils;
import com.stepstyle.catalog.dto.request.CategoryRequest;
import com.stepstyle.catalog.dto.response.CategoryResponse;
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
@RequestMapping("/api/v1/categories")
@Tag(name = "Category Management", description = "Public listing and Admin/Seller CRUD for shoe categories")
public class CategoryController {

    private final CatalogMetadataService metadataService;

    public CategoryController(CatalogMetadataService metadataService) {
        this.metadataService = metadataService;
    }

    @GetMapping
    @Operation(summary = "List all shoe categories (Public)")
    public ResponseEntity<ApiResponse<List<CategoryResponse>>> getAllCategories() {
        return ResponseEntity.ok(ApiResponse.success(metadataService.getAllCategories()));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get category by ID (Public)")
    public ResponseEntity<ApiResponse<CategoryResponse>> getCategoryById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success(metadataService.getCategoryById(id)));
    }

    @PostMapping
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Create a category (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<CategoryResponse>> createCategory(
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody CategoryRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        CategoryResponse created = metadataService.createCategory(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Category created successfully", created));
    }

    @PutMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Update a category (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<CategoryResponse>> updateCategory(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @Valid @RequestBody CategoryRequest request) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        return ResponseEntity.ok(ApiResponse.success("Category updated successfully",
                metadataService.updateCategory(id, request)));
    }

    @DeleteMapping("/{id}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Delete a category (Requires SELLER or ADMIN)")
    public ResponseEntity<ApiResponse<Void>> deleteCategory(
            @PathVariable Long id,
            @Parameter(hidden = true) @RequestHeader(value = "Authorization", required = false) String authorization,
            @Parameter(description = "Fallback role header when calling without Bearer JWT")
            @RequestHeader(value = "X-User-Role", required = false) String userRole) {
        SecurityUtils.verifySellerOrAdmin(authorization, userRole);
        metadataService.deleteCategory(id);
        return ResponseEntity.ok(ApiResponse.success("Category deleted successfully", null));
    }
}
