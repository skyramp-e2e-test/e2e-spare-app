// The API loads the product list from the inventory service when it starts; without it, it must not come up.
import { test, expect } from '@playwright/test';
import { compose, run, PROJECT } from '../support/shop-stack';

const IMAGE = `${PROJECT}-api`;

test.beforeAll(() => {
    test.setTimeout(300_000);
    const build = compose(['build', 'api']);
    expect(build.status, build.stderr).toBe(0);
});

test('the API started with the inventory service unreachable exits 1 and says to start inventory first', () => {
    const r = run('docker', ['run', '--rm', '-e', 'INVENTORY_URL=http://127.0.0.1:1', '-e', 'PORT=3999', IMAGE], 30_000);
    expect(r.error, 'the API kept running instead of exiting').toBeUndefined();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('cannot load products from the inventory service');
    expect(r.stderr).toContain('start inventory before the API');
    expect(r.stdout).not.toContain('listening on');
});

test('the API started against an inventory that answers 404 for the product list exits 1', () => {
    const r = run(
        'docker',
        ['run', '--rm', '--network', `${PROJECT}_default`, '-e', 'INVENTORY_URL=http://inventory:4000/nope', '-e', 'PORT=3999', IMAGE],
        30_000,
    );
    expect(r.error, 'the API kept running instead of exiting').toBeUndefined();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('cannot load products from the inventory service (inventory answered 404)');
    expect(r.stdout).not.toContain('listening on');
});
