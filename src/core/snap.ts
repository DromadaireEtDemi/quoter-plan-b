import type { Point } from "./geometry";

/** Plan line work: segments [x1, y1, x2, y2, …] in plan units. */
export interface SegmentSet {
  coords: Float64Array;
  /** 1 for a piece of a flattened curve: its ends are not offered as corners. */
  curve: Uint8Array;
}

export type PlanSnapKind = "end" | "intersection" | "on";

export interface PlanSnap {
  point: Point;
  kind: PlanSnapKind;
  /** Indices of the segments the point lies on, for highlighting. */
  segments: number[];
}

export interface PlanSnapOptions {
  /** Reach of ends and intersections, in plan units. */
  cornerRadius: number;
  /** Reach of the nearest point on a segment, in plan units. */
  lineRadius: number;
  /** Segments shorter than this, in plan units, are ignored (hatching, text strokes). */
  minLength: number;
}

/** Limit on the segments crossed pairwise when looking for intersections. */
const MAX_NEAR = 48;
const EPSILON = 1e-9;

function segmentDistance(s: Float64Array, i: number, p: Point): { d: number; t: number } {
  const ax = s[4 * i];
  const ay = s[4 * i + 1];
  const dx = s[4 * i + 2] - ax;
  const dy = s[4 * i + 3] - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l2));
  return { d: Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)), t };
}

/** Crossing of segments i and j, or null; a shared end of both is not a crossing. */
function crossing(s: Float64Array, i: number, j: number): Point | null {
  const ax = s[4 * i];
  const ay = s[4 * i + 1];
  const rx = s[4 * i + 2] - ax;
  const ry = s[4 * i + 3] - ay;
  const cx = s[4 * j];
  const cy = s[4 * j + 1];
  const qx = s[4 * j + 2] - cx;
  const qy = s[4 * j + 3] - cy;
  const den = rx * qy - ry * qx;
  if (Math.abs(den) < EPSILON) return null;
  const t = ((cx - ax) * qy - (cy - ay) * qx) / den;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;
  const atEnd = (v: number) => v < 1e-6 || v > 1 - 1e-6;
  if (atEnd(t) && atEnd(u)) return null;
  return { x: ax + t * rx, y: ay + t * ry };
}

function isUsable(s: Float64Array, i: number, minLength: number): boolean {
  return Math.hypot(s[4 * i + 2] - s[4 * i], s[4 * i + 3] - s[4 * i + 1]) >= minLength;
}

function nearBox(s: Float64Array, i: number, p: Point, r: number): boolean {
  const x1 = s[4 * i];
  const y1 = s[4 * i + 1];
  const x2 = s[4 * i + 2];
  const y2 = s[4 * i + 3];
  return (
    p.x >= Math.min(x1, x2) - r &&
    p.x <= Math.max(x1, x2) + r &&
    p.y >= Math.min(y1, y2) - r &&
    p.y <= Math.max(y1, y2) + r
  );
}

/**
 * Snaps a plan point to the line work: a segment end or an intersection within
 * `cornerRadius` first, else the nearest point of a segment within `lineRadius`.
 */
export function snapToSegments(
  set: SegmentSet,
  p: Point,
  options: PlanSnapOptions,
): PlanSnap | null {
  const { coords: s, curve } = set;
  const reach = Math.max(options.cornerRadius, options.lineRadius);
  const near: { i: number; d: number }[] = [];
  let corner: PlanSnap | null = null;
  let cornerDistance = options.cornerRadius;
  let line: PlanSnap | null = null;
  let lineDistance = options.lineRadius;

  for (let i = 0; i < s.length / 4; i++) {
    if (!nearBox(s, i, p, reach) || !isUsable(s, i, options.minLength)) continue;
    const { d, t } = segmentDistance(s, i, p);
    if (d > reach) continue;
    if (d <= options.cornerRadius) near.push({ i, d });
    if (!curve[i]) {
      for (const e of [0, 2]) {
        const end = { x: s[4 * i + e], y: s[4 * i + e + 1] };
        const de = Math.hypot(end.x - p.x, end.y - p.y);
        if (de <= cornerDistance) {
          cornerDistance = de;
          corner = { point: end, kind: "end", segments: [i] };
        }
      }
    }
    if (d <= lineDistance) {
      lineDistance = d;
      const ax = s[4 * i];
      const ay = s[4 * i + 1];
      line = {
        point: { x: ax + t * (s[4 * i + 2] - ax), y: ay + t * (s[4 * i + 3] - ay) },
        kind: "on",
        segments: [i],
      };
    }
  }

  near.sort((a, b) => a.d - b.d);
  const candidates = near.slice(0, MAX_NEAR);
  for (let a = 0; a < candidates.length; a++) {
    for (let b = a + 1; b < candidates.length; b++) {
      const x = crossing(s, candidates[a].i, candidates[b].i);
      if (!x) continue;
      const d = Math.hypot(x.x - p.x, x.y - p.y);
      if (d < cornerDistance) {
        cornerDistance = d;
        corner = { point: x, kind: "intersection", segments: [candidates[a].i, candidates[b].i] };
      }
    }
  }
  return corner ?? line;
}

/**
 * Snaps along a constrained direction: the crossing, within `radius` of `p`, of the line
 * from `origin` through `p` with a segment of the line work.
 */
export function snapAlongRay(
  set: SegmentSet,
  origin: Point,
  p: Point,
  radius: number,
  minLength: number,
): PlanSnap | null {
  const s = set.coords;
  const rx = p.x - origin.x;
  const ry = p.y - origin.y;
  if (rx === 0 && ry === 0) return null;
  let best: PlanSnap | null = null;
  let bestDistance = radius;
  for (let i = 0; i < s.length / 4; i++) {
    if (!nearBox(s, i, p, radius) || !isUsable(s, i, minLength)) continue;
    const cx = s[4 * i];
    const cy = s[4 * i + 1];
    const qx = s[4 * i + 2] - cx;
    const qy = s[4 * i + 3] - cy;
    const den = rx * qy - ry * qx;
    if (Math.abs(den) < EPSILON) continue;
    const t = ((cx - origin.x) * qy - (cy - origin.y) * qx) / den;
    const u = ((cx - origin.x) * ry - (cy - origin.y) * rx) / den;
    if (t <= 0 || u < -EPSILON || u > 1 + EPSILON) continue;
    const x = { x: origin.x + t * rx, y: origin.y + t * ry };
    const d = Math.hypot(x.x - p.x, x.y - p.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = { point: x, kind: "intersection", segments: [i] };
    }
  }
  return best;
}
