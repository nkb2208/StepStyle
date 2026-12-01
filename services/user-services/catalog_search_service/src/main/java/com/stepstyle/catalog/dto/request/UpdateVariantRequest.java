package com.stepstyle.catalog.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record UpdateVariantRequest(
        @Size(max = 100, message = "SKU cannot exceed 100 characters")
        String sku,

        @Size(max = 20, message = "Size cannot exceed 20 characters")
        String size,

        @Size(max = 50, message = "Color cannot exceed 50 characters")
        String color,

        @DecimalMin(value = "0.01", message = "Price override must be greater than 0")
        BigDecimal priceOverride,

        @Min(value = 0, message = "Stock quantity cannot be negative")
        Integer stockQuantity
) {}
