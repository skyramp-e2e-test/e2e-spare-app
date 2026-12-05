// Runs the shop's containers with Docker, for the tests of how the API starts against the inventory service.
import { spawnSync, SpawnSyncReturns } from 'child_process';
import path from 'path';

/** The repository root, where docker-compose.yml is. */
export const REPO_DIR = path.resolve(__dirname, '..', '..', '..', '..');
/** The compose project the shop runs under (the one .skyramp/sut/setup.sh starts). */
export const PROJECT = process.env.SUT_COMPOSE_PROJECT || 'skyramp-shop';

export function run(cmd: string, args: string[], timeoutMs: number): SpawnSyncReturns<string> {
    return spawnSync(cmd, args, { cwd: REPO_DIR, encoding: 'utf8', timeout: timeoutMs });
}

export function compose(args: string[], timeoutMs = 300_000): SpawnSyncReturns<string> {
    return run('docker', ['compose', '-p', PROJECT, '-f', 'docker-compose.yml', ...args], timeoutMs);
}
