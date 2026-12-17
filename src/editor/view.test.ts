import { describe, expect, it } from "vitest";
import type { Page, Rotation } from "../core/model";
import { apply, fitView, invert, rotationMatrix, viewMatrix, zoomAt } from "./view";

const page = (rotation: Rotation): Page => ({
  id: "p",
  documentId: "d",
  pageIndex: 0,
  name: "p",
  width: 200,
  height: 100,
  rotation,
  scale: null,
});

describe("rotation", () => {
  it.each([
    [0, { x: 0, y: 0 }, { x: 200, y: 100 }],
    [90, { x: 100, y: 0 }, { x: 0, y: 200 }],
    [180, { x: 200, y: 100 }, { x: 0, y: 0 }],
    [270, { x: 0, y: 200 }, { x: 100, y: 0 }],
  ] as const)("maps page corners for %i°", (rotation, origin, opposite) => {
    const m = rotationMatrix(rotation, 200, 100);
    expect(apply(m, { x: 0, y: 0 })).toEqual(origin);
    expect(apply(m, { x: 200, y: 100 })).toEqual(opposite);
  });

  it("rotates clockwise", () => {
    // The top-right corner goes to the bottom-right after a quarter turn clockwise.
    const m = rotationMatrix(90, 200, 100);
    expect(apply(m, { x: 200, y: 0 })).toEqual({ x: 100, y: 200 });
  });
});

describe("view", () => {
  it("inverts the view matrix", () => {
    const m = viewMatrix({ zoom: 2.5, panX: 30, panY: -12 }, page(90));
    const p = { x: 37, y: 81 };
    const back = apply(invert(m), apply(m, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });

  it("fits and centres a rotated page", () => {
    const view = fitView(page(90), 300, 400, 0, 0);
    expect(view.zoom).toBe(2);
    expect(view.panX).toBe(50);
    expect(view.panY).toBe(0);
  });

  it("zooms around a fixed anchor", () => {
    const before = { zoom: 1, panX: 10, panY: 10 };
    const after = zoomAt(before, 2, { x: 110, y: 60 });
    const plan = apply(invert(viewMatrix(before, page(0))), { x: 110, y: 60 });
    const screen = apply(viewMatrix(after, page(0)), plan);
    expect(screen.x).toBeCloseTo(110);
    expect(screen.y).toBeCloseTo(60);
  });
});
