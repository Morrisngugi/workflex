#!/bin/sh
# Entrypoint script to create workpay_dev database if it doesn't exist
set -e
DB_EXIST=$(psql -U "$POSTGRES_USER" -tAc "SELECT 1 FROM pg_database WHERE datname='workpay_dev'")
if [ "$DB_EXIST" != "1" ]; then
    echo "Creating database workpay_dev..."
    createdb -U "$POSTGRES_USER" workpay_dev
else
    echo "Database workpay_dev already exists."
fi
