import type { Point } from "../core/geometry";
import { type Page, type Rotation, rotatedSize } from "../core/model";

/**
 * 2D affine matrix in canvas order [a, b, c, d, e, f]:
 * x' = a·x + c·y + e, y' = b·x + d·y + f.
 */
export type Matrix = readonly [number, number, number, number, number, number];

/** Zoom (screen pixels per plan unit) and offset of the rotated page on screen. */
export interface View {
  zoom: number;
  panX: number;
  panY: number;
}

export const MIN_ZOOM = 0.005;
export const MAX_ZOOM = 64;

export function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

/** Clockwise rotation of the page, keeping the rotated page in the positive quadrant. */
export function rotationMatrix(rotation: Rotation, width: number, height: number): Matrix {
  switch (rotation) {
    case 90:
      return [0, 1, -1, 0, height, 0];
    case 180:
      return [-1, 0, 0, -1, width, height];
    case 270:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/** Plan coordinates to screen (CSS pixels relative to the editor). */
export function viewMatrix(view: View, page: Pick<Page, "rotation" | "width" | "height">): Matrix {
  const r = rotationMatrix(page.rotation, page.width, page.height);
  return multiply([view.zoom, 0, 0, view.zoom, view.panX, view.panY], r);
}

export function cssMatrix(m: Matrix): string {
  return `matrix(${m.join(",")})`;
}

/**
 * View that shows the whole rotated page centred in the viewport, below the hint bar
 * that overlays the top of the editor (`topInset`).
 */
export function fitView(
  page: Page,
  viewportWidth: number,
  viewportHeight: number,
  margin = 24,
  topInset = 40,
): View {
  const { width, height } = rotatedSize(page);
  const availableHeight = viewportHeight - topInset;
  const zoom = clampZoom(
    Math.min(
      Math.max(viewportWidth - 2 * margin, 1) / width,
      Math.max(availableHeight - 2 * margin, 1) / height,
    ),
  );
  return {
    zoom,
    panX: (viewportWidth - width * zoom) / 2,
    panY: topInset + (availableHeight - height * zoom) / 2,
  };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Zooms by `factor` keeping the screen point `anchor` fixed. */
export function zoomAt(view: View, factor: number, anchor: Point): View {
  const zoom = clampZoom(view.zoom * factor);
  const k = zoom / view.zoom;
  return {
    zoom,
    panX: anchor.x - (anchor.x - view.panX) * k,
    panY: anchor.y - (anchor.y - view.panY) * k,
  };
}

/** Pans so that the plan point `target` sits at the screen point `at`. */
export function centerOn(
  view: View,
  page: Pick<Page, "rotation" | "width" | "height">,
  target: Point,
  at: Point,
): View {
  const current = apply(viewMatrix(view, page), target);
  return { ...view, panX: view.panX + at.x - current.x, panY: view.panY + at.y - current.y };
}
