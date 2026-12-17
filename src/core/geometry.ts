import { difference, type Geom, intersection, union } from "polyclip-ts";
import polylabel from "polylabel";

/** 2D point in plan units, or in screen pixels depending on context. */
export interface Point {
  x: number;
  y: number;
}

type Ring = [number, number][];
type MultiPolygon = Ring[][];

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Sum of the segment lengths of an open polyline. */
export function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** Length of the closed outline of a polygon. */
export function polygonPerimeter(points: readonly Point[]): number {
  if (points.length < 2) return 0;
  return polylineLength(points) + distance(points[points.length - 1], points[0]);
}

/** Unsigned area of a simple polygon (shoelace formula). */
export function shoelaceArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function toRing(points: readonly Point[]): Ring {
  return points.map((p) => [p.x, p.y]);
}

function multiPolygonArea(geom: MultiPolygon): number {
  let total = 0;
  for (const polygon of geom) {
    polygon.forEach((ring, index) => {
      const area = shoelaceArea(ring.map(([x, y]) => ({ x, y })));
      total += index === 0 ? area : -area;
    });
  }
  return total;
}

function isUsableRing(points: readonly Point[]): boolean {
  if (points.length < 3) return false;
  const [width, height] = boundsSize(points);
  return width > 0 && height > 0;
}

/**
 * Area of a polygon once its deductions are removed. Self-intersecting outlines are
 * normalised, deductions are clipped to the outline and counted once where they overlap.
 */
export function deductedArea(
  outline: readonly Point[],
  deductions: readonly (readonly Point[])[],
): { gross: number; deducted: number; net: number } {
  if (!isUsableRing(outline)) return { gross: 0, deducted: 0, net: 0 };
  const outer: Geom = [toRing(outline)];
  const holes: Geom[] = deductions.filter(isUsableRing).map((d) => [toRing(d)]);
  try {
    const gross = multiPolygonArea(union(outer));
    if (holes.length === 0) return { gross, deducted: 0, net: gross };
    const removed = multiPolygonArea(intersection(outer, union(holes[0], ...holes.slice(1))));
    return { gross, deducted: removed, net: gross - removed };
  } catch {
    const gross = shoelaceArea(outline);
    return { gross, deducted: 0, net: gross };
  }
}

/** Rings of the visible (net) surface, for rendering with the even-odd rule. */
export function netSurfaceRings(
  outline: readonly Point[],
  deductions: readonly (readonly Point[])[],
): Point[][] {
  if (!isUsableRing(outline)) return [];
  const holes: Geom[] = deductions.filter(isUsableRing).map((d) => [toRing(d)]);
  if (holes.length === 0) return [outline.slice()];
  try {
    const result = difference([toRing(outline)], ...holes);
    return result.flatMap((polygon) => polygon.map((ring) => ring.map(([x, y]) => ({ x, y }))));
  } catch {
    return [outline.slice()];
  }
}

/** Closest point to `p` on segment [a, b], with its parameter along the segment. */
export function closestPointOnSegment(
  p: Point,
  a: Point,
  b: Point,
): { point: Point; t: number; distance: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  const point = { x: a.x + t * dx, y: a.y + t * dy };
  return { point, t, distance: distance(p, point) };
}

/**
 * Constrains `target` to the closest direction from `origin` that is a multiple of
 * `stepDegrees`, keeping the projected length.
 */
export function constrainAngle(origin: Point, target: Point, stepDegrees = 45): Point {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  if (dx === 0 && dy === 0) return { ...target };
  const step = (stepDegrees * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const length = dx * ux + dy * uy;
  return { x: origin.x + ux * length, y: origin.y + uy * length };
}

/** Even-odd point-in-polygon test. */
export function pointInPolygon(p: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Centre of mass of a simple polygon; the vertex average when its area is zero. */
export function areaCentroid(points: readonly Point[]): Point {
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    twiceArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(twiceArea) < 1e-12) return centroid(points);
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

function distanceToOutline(p: Point, points: readonly Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    best = Math.min(
      best,
      closestPointOnSegment(p, points[i], points[(i + 1) % points.length]).distance,
    );
  }
  return best;
}

/**
 * Where a polygon label reads best: its centre of mass when that lies well inside,
 * otherwise the inner point farthest from the edges (concave shapes).
 */
export function polygonLabelPoint(points: readonly Point[]): Point {
  if (points.length < 3) return centroid(points);
  const center = areaCentroid(points);
  const span = Math.max(...boundsSize(points));
  const [x, y] = polylabel([toRing(points)], Math.max(span / 200, 1e-6));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return center;
  const pole = { x, y };
  const inside = pointInPolygon(center, points);
  if (inside && distanceToOutline(center, points) >= 0.5 * distanceToOutline(pole, points)) {
    return center;
  }
  return pole;
}

/** Point halfway along a polyline. */
export function polylineMidpoint(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const half = polylineLength(points) / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const segment = distance(points[i - 1], points[i]);
    if (walked + segment >= half && segment > 0) {
      const t = (half - walked) / segment;
      return {
        x: points[i - 1].x + t * (points[i].x - points[i - 1].x),
        y: points[i - 1].y + t * (points[i].y - points[i - 1].y),
      };
    }
    walked += segment;
  }
  return { ...points[0] };
}

export function centroid(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function bounds(points: readonly Point[]): Bounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

function boundsSize(points: readonly Point[]): [number, number] {
  const b = bounds(points);
  return [b.maxX - b.minX, b.maxY - b.minY];
}
