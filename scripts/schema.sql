-- Tables for the orders app. The API applies this at start; scripts/seed.sh applies it too, so the order doesn't matter.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS products (id serial PRIMARY KEY, sku text UNIQUE NOT NULL, name text NOT NULL, price integer NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id serial PRIMARY KEY, product_id integer NOT NULL REFERENCES products(id), qty integer NOT NULL, status text NOT NULL);
