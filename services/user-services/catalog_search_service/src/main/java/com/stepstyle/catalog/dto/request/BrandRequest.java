package com.stepstyle.catalog.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record BrandRequest(
        @NotBlank(message = "Brand name cannot be blank")
        @Size(max = 120, message = "Brand name cannot exceed 120 characters")
        String name,

        String logoUrl
) {}
