import { OPS, type PDFPageProxy } from "pdfjs-dist";
import type { SegmentSet } from "../core/snap";
import { getPdfPage } from "./documents";

/** Path commands inside a `constructPath` buffer, as pdf.js `DrawOPS` numbers them. */
const DRAW = { moveTo: 0, lineTo: 1, curveTo: 2, quadraticCurveTo: 3, closePath: 4 } as const;

/** Painting operators that end a visible path (`endPath` only sets a clip). */
const PAINT_OPS: ReadonlySet<number> = new Set([
  OPS.stroke,
  OPS.closeStroke,
  OPS.fill,
  OPS.eoFill,
  OPS.fillStroke,
  OPS.eoFillStroke,
  OPS.closeFillStroke,
  OPS.closeEOFillStroke,
]);
const FILL_ONLY_OPS: ReadonlySet<number> = new Set([OPS.fill, OPS.eoFill]);

/** Maximum distance, in plan units, between a Bézier curve and its flattened segments. */
const CURVE_TOLERANCE = 0.25;

type Transform = [number, number, number, number, number, number];

function multiply(m: Transform, n: ArrayLike<number>): Transform {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function isWhite(color: unknown): boolean {
  return typeof color === "string" && color.toLowerCase() === "#ffffff";
}

/**
 * Line work of a PDF page in plan units (pdf.js viewport at scale 1, so /Rotate included):
 * every stroked or filled path edge, Bézier curves flattened, duplicates and white fills
 * (masks behind text) left out.
 */
export async function extractPlanSegments(page: PDFPageProxy): Promise<SegmentSet> {
  const opList = await page.getOperatorList();
  const base = page.getViewport({ scale: 1 }).transform as Transform;
  const { fnArray, argsArray } = opList;
  const coords: number[] = [];
  const curve: number[] = [];
  const seen = new Set<string>();
  const round = (v: number) => Math.round(v * 100);
  const push = (x1: number, y1: number, x2: number, y2: number, isCurve: boolean) => {
    if (x1 === x2 && y1 === y2) return;
    const forward = x1 < x2 || (x1 === x2 && y1 < y2);
    const key = forward
      ? `${round(x1)},${round(y1)},${round(x2)},${round(y2)}`
      : `${round(x2)},${round(y2)},${round(x1)},${round(y1)}`;
    if (seen.has(key)) return;
    seen.add(key);
    coords.push(x1, y1, x2, y2);
    curve.push(isCurve ? 1 : 0);
  };

  let ctm: Transform = [...base];
  let fill: unknown = "#000000";
  const stack: { ctm: Transform; fill: unknown }[] = [];

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    switch (fn) {
      case OPS.save:
        stack.push({ ctm, fill });
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd: {
        const saved = stack.pop();
        if (saved) ({ ctm, fill } = saved);
        break;
      }
      case OPS.paintFormXObjectBegin:
        stack.push({ ctm, fill });
        if (args?.[0]) ctm = multiply(ctm, args[0]);
        break;
      case OPS.transform:
        ctm = multiply(ctm, args);
        break;
      case OPS.setFillRGBColor:
        fill = args[0];
        break;
      case OPS.constructPath: {
        const [paintOp, [buffer]] = args as [number, [ArrayLike<number> | null]];
        if (!buffer || !PAINT_OPS.has(paintOp)) break;
        if (FILL_ONLY_OPS.has(paintOp) && isWhite(fill)) break;
        const [a, b, c, d, e, f] = ctm;
        let startX = 0;
        let startY = 0;
        let x = 0;
        let y = 0;
        for (let k = 0; k < buffer.length; ) {
          switch (buffer[k++]) {
            case DRAW.moveTo:
              x = a * buffer[k] + c * buffer[k + 1] + e;
              y = b * buffer[k] + d * buffer[k + 1] + f;
              startX = x;
              startY = y;
              k += 2;
              break;
            case DRAW.lineTo: {
              const nx = a * buffer[k] + c * buffer[k + 1] + e;
              const ny = b * buffer[k] + d * buffer[k + 1] + f;
              k += 2;
              push(x, y, nx, ny, false);
              x = nx;
              y = ny;
              break;
            }
            case DRAW.curveTo: {
              const x1 = a * buffer[k] + c * buffer[k + 1] + e;
              const y1 = b * buffer[k] + d * buffer[k + 1] + f;
              const x2 = a * buffer[k + 2] + c * buffer[k + 3] + e;
              const y2 = b * buffer[k + 2] + d * buffer[k + 3] + f;
              const x3 = a * buffer[k + 4] + c * buffer[k + 5] + e;
              const y3 = b * buffer[k + 4] + d * buffer[k + 5] + f;
              k += 6;
              const hull =
                Math.hypot(x1 - x, y1 - y) +
                Math.hypot(x2 - x1, y2 - y1) +
                Math.hypot(x3 - x2, y3 - y2);
              const pieces = Math.max(
                1,
                Math.min(64, Math.ceil(Math.sqrt(hull / CURVE_TOLERANCE))),
              );
              let px = x;
              let py = y;
              for (let s = 1; s <= pieces; s++) {
                const t = s / pieces;
                const u = 1 - t;
                const qx = u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
                const qy = u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
                push(px, py, qx, qy, true);
                px = qx;
                py = qy;
              }
              x = x3;
              y = y3;
              break;
            }
            case DRAW.quadraticCurveTo:
              x = a * buffer[k + 2] + c * buffer[k + 3] + e;
              y = b * buffer[k + 2] + d * buffer[k + 3] + f;
              k += 4;
              break;
            case DRAW.closePath:
              push(x, y, startX, startY, false);
              x = startX;
              y = startY;
              break;
            default:
              // Unknown command: the buffer layout is not understood, stop reading this path.
              k = buffer.length;
          }
        }
        break;
      }
      default:
    }
  }
  return { coords: Float64Array.from(coords), curve: Uint8Array.from(curve) };
}

/** Extractions by page proxy: released with the document that owns the page. */
const cache = new WeakMap<PDFPageProxy, Promise<SegmentSet>>();

/** Line work of a PDF page of the project, or null for an image page. */
export async function loadPlanSegments(
  documentId: string,
  pageIndex: number,
): Promise<SegmentSet | null> {
  const page = await getPdfPage(documentId, pageIndex);
  if (!page) return null;
  let segments = cache.get(page);
  if (!segments) {
    segments = extractPlanSegments(page);
    segments.catch(() => cache.delete(page));
    cache.set(page, segments);
  }
  return segments;
}
