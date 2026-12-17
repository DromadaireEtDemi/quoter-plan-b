import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const FIXTURES = path.join(import.meta.dirname, "..", "fixtures");

/** PDF points per millimetre on paper. */
export const MM = 72 / 25.4;

export async function addPlan(page: Page, fixture: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("add-plan").click();
  await (await chooser).setFiles(path.join(FIXTURES, fixture));
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("status-zoom")).toBeVisible();
}

/** Screen position (page coordinates) of a plan point, from the editor transform. */
export async function planToScreen(
  page: Page,
  x: number,
  y: number,
): Promise<{ x: number; y: number }> {
  const editor = page.getByTestId("editor");
  const box = await editor.boundingBox();
  const matrix = (await editor.getAttribute("data-matrix"))?.split(",").map(Number);
  if (!box || !matrix) throw new Error("editor not ready");
  const [a, b, c, d, e, f] = matrix;
  return { x: box.x + a * x + c * y + e, y: box.y + b * x + d * y + f };
}

export async function clickPlan(
  page: Page,
  x: number,
  y: number,
  offset = { x: 0, y: 0 },
): Promise<void> {
  const p = await planToScreen(page, x, y);
  await page.mouse.click(p.x + offset.x, p.y + offset.y);
}

export async function setPdfRatio(page: Page, ratio: number): Promise<void> {
  await page.getByTestId("scale-status").click();
  await page.getByTestId("ratio-input").fill(String(ratio));
  await page.getByTestId("apply-ratio").click();
  await page.getByTestId("close-scale").click();
  await expect(page.getByTestId("scale-status")).toHaveText(`Échelle : 1:${ratio}`);
}

/** Corners, in plan units, of the 100 x 50 mm rectangle of the PDF fixture (10 x 5 m at 1:100). */
export const ROOM = {
  left: 50 * MM,
  top: 50 * MM,
  right: 150 * MM,
  bottom: 100 * MM,
};

/** Number shown in a value such as "1 234,56 m²". */
export function parseShownNumber(text: string): number {
  return Number.parseFloat(text.replace(/[\s ]/g, "").replace(",", "."));
}

/**
 * Checks a measured value shown under `testId`. Playwright's WebKit truncates mouse positions to
 * whole CSS pixels, so a value traced there drifts by up to one pixel per edge: it is compared
 * with a tolerance instead of exactly.
 */
export async function expectValue(page: Page, testId: string, expected: string): Promise<void> {
  const locator = page.getByTestId(testId);
  if (page.context().browser()?.browserType().name() !== "webkit") {
    await expect(locator).toHaveText(expected);
    return;
  }
  const target = parseShownNumber(expected);
  const tolerance = 0.015 * target + 0.12;
  await expect
    .poll(async () => Math.abs(parseShownNumber((await locator.textContent()) ?? "") - target))
    .toBeLessThanOrEqual(tolerance);
}
