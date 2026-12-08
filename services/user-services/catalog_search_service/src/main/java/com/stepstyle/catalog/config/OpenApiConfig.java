package com.stepstyle.catalog.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI customOpenAPI() {
        return new OpenAPI()
                .components(new Components()
                        .addSecuritySchemes("bearerAuth", new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")
                                .description("JWT access token issued by Auth Service (ADMIN or SELLER role)")))
                .info(new Info()
                        .title("StepStyle - Catalog & Search Microservice API")
                        .description("REST API documentation for managing shoes, variants, categories, brands, inventory synchronization, and search priority ranking.")
                        .version("1.0.0")
                        .contact(new Contact()
                                .name("StepStyle Engineering Team")
                                .email("engineering@stepstyle.com")
                                .url("https://stepstyle.com"))
                        .license(new License()
                                .name("Apache 2.0")
                                .url("https://www.apache.org/licenses/LICENSE-2.0.html")))
                .servers(List.of(
                        new Server().url("http://localhost:8083").description("Local Development Server")
                ));
    }
}
