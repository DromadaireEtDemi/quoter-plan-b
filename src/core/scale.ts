import { distance, type Point } from "./geometry";

/** Paper length of one PDF unit (1/72 inch), in meters. */
export const PDF_UNIT_METERS = 0.0254 / 72;

/** Drawing ratios offered for PDF pages (1:n). */
export const COMMON_RATIOS = [1, 5, 10, 20, 25, 50, 75, 100, 200, 250, 500, 1000, 2000, 5000];

/** Meters per plan unit from a known dimension measured on the plan. */
export function scaleFromCalibration(p1: Point, p2: Point, realMeters: number): number {
  const planLength = distance(p1, p2);
  if (planLength <= 0) throw new Error("La cote de référence est de longueur nulle.");
  if (!(realMeters > 0)) throw new Error("La longueur réelle doit être positive.");
  return realMeters / planLength;
}

/** Meters per plan unit for a PDF page drawn at 1:ratio. */
export function scaleFromPdfRatio(ratio: number): number {
  if (!(ratio > 0)) throw new Error("Le ratio doit être positif.");
  return PDF_UNIT_METERS * ratio;
}

/** Drawing ratio (n in 1:n) equivalent to a PDF page scale. */
export function pdfRatioFromScale(metersPerUnit: number): number {
  return metersPerUnit / PDF_UNIT_METERS;
}

/** "1:100", or "1:98,4" when the ratio is not a round number. */
export function formatRatio(ratio: number): string {
  const rounded = Math.round(ratio);
  if (Math.abs(ratio - rounded) < 0.05) return `1:${rounded}`;
  return `1:${ratio.toFixed(1).replace(".", ",")}`;
}
