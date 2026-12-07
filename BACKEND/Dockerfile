# KM100 OJT Laravel API - container image for Railway / Render.
#
# Build context: this BACKEND directory.
#   Railway : New service -> Deploy from repo -> Root Directory = BACKEND
#   Render  : New Web Service -> Docker -> Dockerfile = BACKEND/Dockerfile,
#             Docker Build Context Directory = BACKEND
#
# The app has no separate queue/worker: Apache + php artisan serve the /api
# routes directly, and MySQL is provided by the platform (or an external host).

# --- Composer dependencies (built for Linux, not copied from Windows) --------
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist \
      --optimize-autoloader --no-scripts --ignore-platform-reqs

# --- Runtime -----------------------------------------------------------------
FROM php:8.3-apache

# Laravel's front controller lives in public/.
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
 && sed -ri -e 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
 && a2enmod rewrite headers \
 && docker-php-ext-install pdo_mysql \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /var/www/html
COPY . .
COPY --from=vendor /app/vendor ./vendor

RUN mkdir -p storage/framework/cache storage/framework/sessions \
             storage/framework/views storage/logs bootstrap/cache \
             public/documents/uploads \
 && chown -R www-data:www-data storage bootstrap/cache public/documents

COPY docker/start.sh /usr/local/bin/start-app
RUN chmod +x /usr/local/bin/start-app

EXPOSE 8080
CMD ["start-app"]
