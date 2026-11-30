// Applies every migrations/*.sql file in order, once each.
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
    const dir = path.join(__dirname, '..', 'migrations');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
        const done = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
        if (done.rowCount) continue;
        await pool.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        console.log('applied ' + file);
    }
    await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
