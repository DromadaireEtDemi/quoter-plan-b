import { describe, expect, it } from "vitest";
import {
  closestPointOnSegment,
  constrainAngle,
  deductedArea,
  netSurfaceRings,
  pointInPolygon,
  polygonLabelPoint,
  polygonPerimeter,
  polylineLength,
  polylineMidpoint,
  shoelaceArea,
} from "./geometry";

const square = (x: number, y: number, size: number) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

describe("lengths", () => {
  it("sums polyline segments", () => {
    expect(
      polylineLength([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 10 },
      ]),
    ).toBe(11);
  });

  it("closes the outline for a perimeter", () => {
    expect(polygonPerimeter(square(0, 0, 2))).toBe(8);
  });

  it("returns 0 for a single point", () => {
    expect(polylineLength([{ x: 1, y: 1 }])).toBe(0);
    expect(polygonPerimeter([{ x: 1, y: 1 }])).toBe(0);
  });
});

describe("areas", () => {
  it("computes the area regardless of winding", () => {
    expect(shoelaceArea(square(0, 0, 10))).toBe(100);
    expect(shoelaceArea(square(0, 0, 10).reverse())).toBe(100);
  });

  it("removes a deduction inside the outline", () => {
    const result = deductedArea(square(0, 0, 10), [square(2, 2, 2)]);
    expect(result.gross).toBeCloseTo(100);
    expect(result.deducted).toBeCloseTo(4);
    expect(result.net).toBeCloseTo(96);
  });

  it("counts overlapping deductions once", () => {
    const result = deductedArea(square(0, 0, 10), [square(0, 0, 4), square(2, 2, 4)]);
    expect(result.deducted).toBeCloseTo(16 + 16 - 4);
  });

  it("ignores the part of a deduction outside the outline", () => {
    const result = deductedArea(square(0, 0, 10), [square(8, 8, 4)]);
    expect(result.deducted).toBeCloseTo(4);
    expect(result.net).toBeCloseTo(96);
  });

  it("handles a self-intersecting outline", () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];
    expect(deductedArea(bowtie, []).gross).toBeCloseTo(2);
  });

  it("returns zero for degenerate outlines", () => {
    expect(
      deductedArea(
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        [],
      ).net,
    ).toBe(0);
  });

  it("builds the net surface rings with a hole", () => {
    const rings = netSurfaceRings(square(0, 0, 10), [square(2, 2, 2)]);
    expect(rings).toHaveLength(2);
  });
});

describe("helpers", () => {
  it("projects a point on a segment", () => {
    const r = closestPointOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 });
    expect(r.point).toEqual({ x: 5, y: 0 });
    expect(r.t).toBe(0.5);
    expect(r.distance).toBe(3);
  });

  it("clamps to the segment ends", () => {
    expect(closestPointOnSegment({ x: -5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }).t).toBe(0);
  });

  it("constrains to horizontal, vertical and 45° directions", () => {
    const o = { x: 0, y: 0 };
    const h = constrainAngle(o, { x: 10, y: 1 });
    expect(h.x).toBeCloseTo(10);
    expect(h.y).toBeCloseTo(0);
    const v = constrainAngle(o, { x: -1, y: -10 });
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeCloseTo(-10);
    const d = constrainAngle(o, { x: 10, y: 9 });
    expect(d.x).toBeCloseTo(d.y);
  });

  it("tests point inclusion", () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square(0, 0, 10))).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, square(0, 0, 10))).toBe(false);
  });

  it("places polygon labels inside concave shapes", () => {
    const l = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(pointInPolygon(polygonLabelPoint(l), l)).toBe(true);
  });

  it("finds the midpoint along a polyline", () => {
    expect(
      polylineMidpoint([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toEqual({ x: 10, y: 0 });
  });
});

describe("label placement", () => {
  it("centres labels of convex shapes", () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 0, y: 10 },
    ];
    const p = polygonLabelPoint(rect);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(5);
  });
});
