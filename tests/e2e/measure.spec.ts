import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addPlan, clickPlan, expectValue, MM, planToScreen, ROOM, setPdfRatio } from "./helpers";

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
});

test.describe("plans and scale", () => {
  test("opens every page of a PDF and warns until a scale is set", async ({ page }) => {
    await addPlan(page, "plan-1-100.pdf");
    await expect(page.getByTestId("page-list").locator("li")).toHaveCount(2);
    await expect(page.getByRole("alert")).toContainText("Échelle non définie");
    await setPdfRatio(page, 100);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("calibrates an image from a known dimension", async ({ page }) => {
    await addPlan(page, "plan.bmp");
    await page.keyboard.press("k");
    await clickPlan(page, 100, 100);
    await clickPlan(page, 300, 100);
    await page.getByTestId("calibration-length").fill("4");
    await page.getByTestId("calibration-unit").selectOption("m");
    await page.getByTestId("calibration-ok").click();
    await expect(page.getByTestId("scale-status")).toHaveText("Échelle : 1 px = 20,00 mm");

    await page.keyboard.press("d");
    await clickPlan(page, 100, 100);
    await clickPlan(page, 100, 200);
    await expectValue(page, "value-length", "2,00 m");
  });

  test("copies a scale to another page", async ({ page }) => {
    await addPlan(page, "plan-1-100.pdf");
    await setPdfRatio(page, 100);
    await page.getByTestId("scale-status").click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: /Copier l'échelle/ }).click();
    await page.getByTestId("close-scale").click();
    await page.getByTestId("page-list").getByText("plan-1-100 - 2").click();
    await expect(page.getByTestId("scale-status")).toHaveText("Échelle : 1:100");
  });
});

test.describe("measuring", () => {
  test.beforeEach(async ({ page }) => {
    await addPlan(page, "plan-1-100.pdf");
    await setPdfRatio(page, 100);
  });

  test("measures a rectangle", async ({ page }) => {
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await expectValue(page, "value-net", "50,00 m²");
    await expectValue(page, "value-perimeter", "30,00 m");
    await expectValue(page, "group-total", "50,00 m²");
  });

  test("measures a polygon closed on its first point, then removes a deduction", async ({
    page,
  }) => {
    await page.keyboard.press("a");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await clickPlan(page, ROOM.left, ROOM.bottom);
    await clickPlan(page, ROOM.left, ROOM.top);
    await expectValue(page, "value-net", "50,00 m²");

    await page.keyboard.press("s");
    await page.getByRole("combobox", { name: "Forme" }).selectOption("rectangle");
    await clickPlan(page, 60 * MM, 60 * MM);
    await clickPlan(page, 80 * MM, 70 * MM);
    await expectValue(page, "value-gross", "50,00 m²");
    await expectValue(page, "value-deducted", "2,00 m²");
    await expectValue(page, "value-net", "48,00 m²");
  });

  test("measures a polyline finished with Enter", async ({ page }) => {
    await page.keyboard.press("l");
    await clickPlan(page, ROOM.left, 120 * MM);
    await clickPlan(page, ROOM.right, 120 * MM);
    await clickPlan(page, ROOM.right, 140 * MM);
    await page.keyboard.press("Enter");
    await expectValue(page, "value-length", "12,00 m");
  });

  test("finishes a polyline with a double-click without doubling the last point", async ({
    page,
  }) => {
    await page.keyboard.press("l");
    await clickPlan(page, ROOM.left, 120 * MM);
    const end = await planToScreen(page, ROOM.right, 120 * MM);
    await page.mouse.click(end.x, end.y);
    await page.mouse.dblclick(end.x, end.y);
    await expectValue(page, "value-length", "10,00 m");
    await page.getByTestId("tool-select").click();
    await expect(page.locator(".vertex-handle")).toHaveCount(2);
  });

  test("snaps to an existing vertex", async ({ page }) => {
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await clickPlan(page, ROOM.right, ROOM.top, { x: 4, y: -3 });
    await clickPlan(page, 180 * MM, ROOM.bottom);
    await expectValue(page, "value-net", "15,00 m²");
  });

  test("constrains to horizontal with Shift (ortho)", async ({ page }) => {
    await page.getByTestId("toggle-snap").click();
    await page.keyboard.press("d");
    await clickPlan(page, ROOM.left, 120 * MM);
    await page.keyboard.down("Shift");
    await clickPlan(page, ROOM.right, 120 * MM, { x: 0, y: 25 });
    await page.keyboard.up("Shift");
    await expectValue(page, "value-length", "10,00 m");
  });

  test("edits a vertex, then undoes and redoes", async ({ page }) => {
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    const before = await page.getByTestId("value-net").textContent();
    await page.keyboard.press("v");
    const from = await planToScreen(page, ROOM.right, ROOM.bottom);
    const to = await planToScreen(page, ROOM.right, 150 * MM);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    // The dragged corner makes a trapezoid with parallel sides of 5 and 10 m, 10 m apart: 75 m².
    await expectValue(page, "value-net", "75,00 m²");
    const after = await page.getByTestId("value-net").textContent();
    await page.keyboard.press("Control+z");
    await expect(page.getByTestId("value-net")).toHaveText(before ?? "");
    await page.keyboard.press("Control+y");
    await expect(page.getByTestId("value-net")).toHaveText(after ?? "");
  });

  test("keeps measurements on the plan when the page rotates", async ({ page }) => {
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await page.getByTestId("rotate-right").click();
    const label = page.locator(".measure-label");
    const box = await label.boundingBox();
    const center = await planToScreen(
      page,
      (ROOM.left + ROOM.right) / 2,
      (ROOM.top + ROOM.bottom) / 2,
    );
    expect(box).not.toBeNull();
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - center.x)).toBeLessThan(3);
    expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - center.y)).toBeLessThan(3);
    await expectValue(page, "group-total", "50,00 m²");
  });

  test("labels a measurement and shows it in the results", async ({ page }) => {
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await page.getByTestId("measurement-label").fill("Séjour");
    await page.getByTestId("measurement-label").press("Enter");
    await expect(page.locator(".measure-label")).toContainText("Séjour");
    await expect(page.getByTestId("group-list")).toContainText("Séjour");
  });
});

test.describe("files", () => {
  test("saves a project and reopens it", async ({ page }, testInfo) => {
    await addPlan(page, "plan-1-100.pdf");
    await setPdfRatio(page, 100);
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await expectValue(page, "group-total", "50,00 m²");
    const total = await page.getByTestId("group-total").textContent();

    const download = page.waitForEvent("download");
    await page.getByTestId("save-project").click();
    const file = testInfo.outputPath("projet.qpb");
    await (await download).saveAs(file);

    await page.reload();
    await expect(page.getByText("Aucun plan ouvert")).toBeVisible();
    const chooser = page.waitForEvent("filechooser");
    await page.getByTestId("open-project").click();
    await (await chooser).setFiles(file);
    await expect(page.getByTestId("page-list").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("scale-status")).toHaveText("Échelle : 1:100");
    await expect(page.getByTestId("group-total")).toHaveText(total ?? "");
  });

  test("exports the takeoff as CSV", async ({ page }) => {
    await addPlan(page, "plan-1-100.pdf");
    await setPdfRatio(page, 100);
    await page.keyboard.press("r");
    await clickPlan(page, ROOM.left, ROOM.top);
    await clickPlan(page, ROOM.right, ROOM.bottom);
    await expectValue(page, "value-net", "50,00 m²");
    await expectValue(page, "value-perimeter", "30,00 m");
    const area = (await page.getByTestId("value-net").textContent())?.replace(" m²", "");
    const perimeter = (await page.getByTestId("value-perimeter").textContent())?.replace(" m", "");
    const download = page.waitForEvent("download");
    await page.getByTestId("export-csv").click();
    const csv = await readFile((await (await download).path()) ?? "", "utf8");
    expect(csv).toContain(
      `plan-1-100 - 1;Surfaces;Surface 1;Surface;;;${area};0,00;${area};${perimeter}`,
    );
  });
});
