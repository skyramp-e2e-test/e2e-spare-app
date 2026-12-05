// Starting the shop the documented way (docker compose up) leaves the API serving carts priced from inventory.
// It restarts the shared stack: run it on its own (restore with bash .skyramp/sut/setup.sh if it stops midway).
import { test, expect } from '@playwright/test';
import { compose, run, PROJECT } from '../support/shop-stack';

const API_URL = process.env.SKYRAMP_TEST_SERVICE_URL_API || 'http://localhost:3000';
const API_CONTAINER = `${PROJECT}-api-1`;

async function healthy(): Promise<boolean> {
    try {
        return (await fetch(`${API_URL}/health`)).status === 200;
    } catch {
        return false;
    }
}

const running = () => run('docker', ['inspect', '-f', '{{.State.Running}}', API_CONTAINER], 30_000).stdout.trim();

test('docker compose up starts the API serving carts, on every cold start', async () => {
    test.setTimeout(600_000);
    for (let start = 1; start <= 5; start++) {
        expect(compose(['down', '--remove-orphans']).status, `down #${start}`).toBe(0);
        const up = compose(['up', '-d']);
        expect(up.status, `up #${start}: ${up.stderr}`).toBe(0);

        // Poll until the API answers, or its container has stopped (it exits when it cannot load the product list).
        await expect
            .poll(async () => ((await healthy()) ? 'up' : running() === 'false' ? 'api exited' : 'starting'), {
                message: `start #${start}: API health`,
                timeout: 60_000,
                intervals: [500],
            })
            .not.toBe('starting');
        expect(await healthy(), `start #${start}: GET /health`).toBe(true);
        expect(running(), `start #${start}: api container running`).toBe('true');
        const cart = await fetch(`${API_URL}/api/carts`, { method: 'POST' });
        expect(cart.status, `start #${start}: POST /api/carts`).toBe(201);
        const logs = compose(['logs', '--no-color', 'api'], 30_000).stdout;
        expect(logs, `start #${start}: api log`).toContain('listening on 3000 (3 products)');
    }
});
