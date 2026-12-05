#!/bin/sh
# Seeds the database: products, orders, and the test user from SEED_USER / SEED_PASSWORD (read from the environment;
# never stored in this repository). Run after the database is up:  docker compose up -d db && scripts/seed.sh
set -eu
: "${SEED_USER:?SEED_USER is not set}"
: "${SEED_PASSWORD:?SEED_PASSWORD is not set}"
cd "$(dirname "$0")/.."
# The values go into the db container through its environment, not on this machine's command line.
docker compose exec -T -e SEED_USER -e SEED_PASSWORD db sh -c \
    'psql -U app -d app -v ON_ERROR_STOP=1 -v seed_user="$SEED_USER" -v seed_password="$SEED_PASSWORD" -f /seed/seed.sql'
echo "Seeded products, orders and user."
