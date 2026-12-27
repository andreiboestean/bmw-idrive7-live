#!/bin/sh
set -e

echo "Starting BMW X5 G05 Operational Portal Container..."

# Ensure /data and /data/uploads exist and have correct permissions
mkdir -p /data/uploads

# Push database schema to persistent SQLite if not initialized
if [ ! -f "/data/bmw.db" ]; then
  echo "Initializing persistent database at /data/bmw.db..."
  npx prisma db push --skip-generate
  echo "Seeding initial vehicle profile, maintenance and wiring data..."
  npx tsx prisma/seed.ts || true
fi

exec "$@"
