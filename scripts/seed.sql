-- Seed data (test values). psql variables seed_user and seed_password come from scripts/seed.sh.
\i /seed/schema.sql
INSERT INTO products (sku, name, price) VALUES
    ('MUG-1', 'Mug', 1200), ('TEE-1', 'T-shirt', 2500), ('CAP-1', 'Cap', 1800)
ON CONFLICT (sku) DO NOTHING;
INSERT INTO orders (product_id, qty, status)
SELECT p.id, o.qty, o.status FROM (VALUES ('MUG-1', 2, 'paid'), ('TEE-1', 1, 'shipped'), ('CAP-1', 3, 'paid')) AS o(sku, qty, status)
JOIN products p ON p.sku = o.sku
WHERE NOT EXISTS (SELECT 1 FROM orders);
INSERT INTO users (username, password_hash) VALUES (:'seed_user', crypt(:'seed_password', gen_salt('bf')))
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash;
