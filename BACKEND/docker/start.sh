#!/bin/sh
# Container entrypoint for Railway / Render.
# Both platforms inject $PORT and expect the process to bind to it.
set -e

PORT="${PORT:-8080}"

sed -ri "s/^Listen 80$/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:80>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

# Configuration comes from platform environment variables, so a config cache
# built at image time would freeze the wrong values.
php artisan config:clear >/dev/null 2>&1 || true
php artisan route:clear >/dev/null 2>&1 || true

mkdir -p storage/framework/cache storage/framework/sessions \
         storage/framework/views storage/logs bootstrap/cache \
         public/documents/uploads
chown -R www-data:www-data storage bootstrap/cache public/documents 2>/dev/null || true

exec apache2-foreground
