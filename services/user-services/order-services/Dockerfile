FROM php:8.2-cli

RUN apt-get update && apt-get install -y \
    unzip \
    git \
    libzip-dev \
    && docker-php-ext-install pdo_mysql zip \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:latest /usr/bin/composer /usr/bin/composer

WORKDIR /app

COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-scripts --no-autoloader

COPY . .

RUN composer dump-autoload --optimize \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs storage/api-docs bootstrap/cache \
    && chmod -R 775 storage bootstrap/cache \
    && php artisan l5-swagger:generate

EXPOSE 8000

CMD ["sh", "-c", "php artisan migrate --path=database/migrations/2026_11_30_000001_add_idempotency_columns_to_donhang_table.php --force || true; php artisan db:seed --class=DemoDataSeeder --force || true; exec php artisan serve --host=0.0.0.0 --port=8000"]