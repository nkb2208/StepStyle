package com.stepstyle.catalog.service;

import com.stepstyle.catalog.dto.request.BrandRequest;
import com.stepstyle.catalog.dto.request.CategoryRequest;
import com.stepstyle.catalog.dto.response.BrandResponse;
import com.stepstyle.catalog.dto.response.CategoryResponse;
import com.stepstyle.catalog.entity.Brand;
import com.stepstyle.catalog.entity.Category;
import com.stepstyle.catalog.exception.DuplicateResourceException;
import com.stepstyle.catalog.exception.ResourceNotFoundException;
import com.stepstyle.catalog.repository.BrandRepository;
import com.stepstyle.catalog.repository.CategoryRepository;
import com.stepstyle.catalog.repository.ProductRepository;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class CatalogMetadataService {

    private final CategoryRepository categoryRepository;
    private final BrandRepository brandRepository;
    private final ProductRepository productRepository;

    public CatalogMetadataService(CategoryRepository categoryRepository,
                                  BrandRepository brandRepository,
                                  ProductRepository productRepository) {
        this.categoryRepository = categoryRepository;
        this.brandRepository = brandRepository;
        this.productRepository = productRepository;
    }

    // ---- Categories ----

    @Transactional(readOnly = true)
    public List<CategoryResponse> getAllCategories() {
        return categoryRepository.findAll(Sort.by(Sort.Direction.ASC, "id"))
                .stream()
                .map(this::toCategoryResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public CategoryResponse getCategoryById(Long id) {
        Category category = categoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category", "id", id));
        return toCategoryResponse(category);
    }

    @Transactional
    public CategoryResponse createCategory(CategoryRequest request) {
        String trimmedName = request.name().trim();
        if (categoryRepository.existsByNameIgnoreCase(trimmedName)) {
            throw new DuplicateResourceException("Category", "name", trimmedName);
        }
        Category category = new Category();
        category.setName(trimmedName);
        category.setDescription(request.description());
        return toCategoryResponse(categoryRepository.save(category));
    }

    @Transactional
    public CategoryResponse updateCategory(Long id, CategoryRequest request) {
        Category category = categoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category", "id", id));
        String trimmedName = request.name().trim();
        categoryRepository.findByNameIgnoreCase(trimmedName).ifPresent(existing -> {
            if (!existing.getId().equals(id)) {
                throw new DuplicateResourceException("Category", "name", trimmedName);
            }
        });
        category.setName(trimmedName);
        category.setDescription(request.description());
        return toCategoryResponse(categoryRepository.save(category));
    }

    @Transactional
    public void deleteCategory(Long id) {
        Category category = categoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category", "id", id));
        if (productRepository.existsByCategoryId(id)) {
            throw new DuplicateResourceException("Cannot delete category ID " + id + " because it is assigned to existing products");
        }
        categoryRepository.delete(category);
    }

    // ---- Brands ----

    @Transactional(readOnly = true)
    public List<BrandResponse> getAllBrands() {
        return brandRepository.findAll(Sort.by(Sort.Direction.ASC, "id"))
                .stream()
                .map(this::toBrandResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public BrandResponse getBrandById(Long id) {
        Brand brand = brandRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Brand", "id", id));
        return toBrandResponse(brand);
    }

    @Transactional
    public BrandResponse createBrand(BrandRequest request) {
        String trimmedName = request.name().trim();
        if (brandRepository.existsByNameIgnoreCase(trimmedName)) {
            throw new DuplicateResourceException("Brand", "name", trimmedName);
        }
        Brand brand = new Brand();
        brand.setName(trimmedName);
        brand.setLogoUrl(request.logoUrl());
        return toBrandResponse(brandRepository.save(brand));
    }

    @Transactional
    public BrandResponse updateBrand(Long id, BrandRequest request) {
        Brand brand = brandRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Brand", "id", id));
        String trimmedName = request.name().trim();
        brandRepository.findByNameIgnoreCase(trimmedName).ifPresent(existing -> {
            if (!existing.getId().equals(id)) {
                throw new DuplicateResourceException("Brand", "name", trimmedName);
            }
        });
        brand.setName(trimmedName);
        brand.setLogoUrl(request.logoUrl());
        return toBrandResponse(brandRepository.save(brand));
    }

    @Transactional
    public void deleteBrand(Long id) {
        Brand brand = brandRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Brand", "id", id));
        if (productRepository.existsByBrandId(id)) {
            throw new DuplicateResourceException("Cannot delete brand ID " + id + " because it is assigned to existing products");
        }
        brandRepository.delete(brand);
    }

    private CategoryResponse toCategoryResponse(Category category) {
        return new CategoryResponse(category.getId(), category.getName(), category.getDescription());
    }

    private BrandResponse toBrandResponse(Brand brand) {
        return new BrandResponse(brand.getId(), brand.getName(), brand.getLogoUrl());
    }
}
