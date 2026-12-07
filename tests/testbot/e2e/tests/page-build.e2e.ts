// The page build the image runs (scripts/build-pages.js: html-validate over public/, then copy to dist/)
// still passes with the sign-in hint, and the built login page carries the hint.
// Runs the repository's own build script on a scratch copy, so the checkout's dist/ is left alone.
import { test, expect } from "@playwright/test";
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const PACKAGE_MODULES = path.resolve(__dirname, "../node_modules");
const HINT_LINE = '<p class="hint" data-testid="login-hint">Use the test user from the README.</p>';

test("the page build validates the pages and writes the login page with the hint to dist", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "page-build-"));
  try {
    for (const entry of ["scripts", "public", ".htmlvalidate.json"]) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(work, entry), { recursive: true });
    }
    const pageCount = fs.readdirSync(path.join(work, "public")).filter((f) => f.endsWith(".html")).length;
    const build = spawnSync(process.execPath, ["scripts/build-pages.js"], {
      cwd: work,
      env: { ...process.env, NODE_PATH: PACKAGE_MODULES },
      encoding: "utf8",
    });
    expect(build.stderr).toBe("");
    expect(build.status).toBe(0);
    expect(build.stdout.trim()).toBe(`Page build OK: ${pageCount} page(s) checked, written to dist/.`);
    const builtLogin = fs.readFileSync(path.join(work, "dist", "login.html"), "utf8");
    expect(builtLogin).toContain(HINT_LINE);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
