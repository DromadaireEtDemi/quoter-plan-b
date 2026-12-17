/**
 * Smoke test of the built Windows app: starts the executable with WebView2 remote
 * debugging, then checks through the real Tauri bridge that a plan dropped on the window
 * opens and renders, and that the app can read and write files outside its own folders.
 *
 * Usage: node scripts/desktop-smoke.mjs <path to quoter-plan-b.exe> [screenshot.png]
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";

const [exe, screenshot = "desktop-smoke.png"] = process.argv.slice(2);
if (!exe) throw new Error("Path to the executable required.");
const port = 9333;
const fixture = path.resolve(import.meta.dirname, "../tests/fixtures/plan-1-100.pdf");
const outDir = mkdtempSync(path.join(tmpdir(), "qpb-smoke-"));
const written = path.join(outDir, "écriture test.bin");

const app = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  stdio: "ignore",
});

let browser;
try {
  for (let i = 0; i < 60 && !browser; i++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      await sleep(500);
    }
  }
  if (!browser) throw new Error("WebView2 debugging port not reachable.");
  const page = browser.contexts()[0].pages()[0];
  await page.waitForSelector("text=Aucun plan ouvert", { timeout: 15000 });

  const checks = await page.evaluate(
    async ({ fixture, written }) => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      const read = await invoke("plugin:fs|read_file", { path: fixture, options: {} });
      await invoke("plugin:fs|write_file", new Uint8Array([1, 2, 3]), {
        headers: { path: encodeURIComponent(written), options: JSON.stringify({}) },
      });
      await invoke("plugin:event|emit", {
        event: "tauri://drag-drop",
        payload: { paths: [fixture], position: { x: 10, y: 10 } },
      });
      return { readBytes: read.byteLength ?? read.length };
    },
    { fixture, written },
  );
  await page.waitForSelector('[data-testid="page-list"] li', { timeout: 15000 });
  await page.waitForFunction(() => {
    const c = document.querySelector('[data-testid="plan-detail"]');
    return c && c.width > 0;
  });
  const pages = await page.locator('[data-testid="page-list"] li').count();
  const title = await page.title();
  await page.screenshot({ path: screenshot });
  const writtenBytes = readFileSync(written).length;
  console.log(JSON.stringify({ ...checks, writtenBytes, pages, title }, null, 2));
  if (checks.readBytes <= 0 || writtenBytes !== 3 || pages !== 2) process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  app.kill();
  rmSync(outDir, { recursive: true, force: true });
}
