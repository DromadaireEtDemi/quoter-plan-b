import { deductedArea, polygonPerimeter, polylineLength } from "./geometry";
import type { Measurement, Page } from "./model";

/**
 * Real-world values of a measurement, in meters and square meters. Every value is null
 * when the page has no scale.
 */
export type MeasurementValues =
  | { kind: "length"; length: number | null }
  | {
      kind: "area";
      grossArea: number | null;
      deductedArea: number | null;
      netArea: number | null;
      perimeter: number | null;
    };

export function measurementValues(
  measurement: Measurement,
  page: Pick<Page, "scale"> | undefined,
): MeasurementValues {
  const k = page?.scale?.metersPerUnit ?? null;
  if (measurement.kind === "length") {
    return { kind: "length", length: k == null ? null : polylineLength(measurement.points) * k };
  }
  if (k == null) {
    return { kind: "area", grossArea: null, deductedArea: null, netArea: null, perimeter: null };
  }
  const area = deductedArea(measurement.points, measurement.deductions);
  return {
    kind: "area",
    grossArea: area.gross * k * k,
    deductedArea: area.deducted * k * k,
    netArea: area.net * k * k,
    perimeter: polygonPerimeter(measurement.points) * k,
  };
}

/** The value a measurement contributes to its group total (length, or net area). */
export function primaryValue(values: MeasurementValues): number | null {
  return values.kind === "length" ? values.length : values.netArea;
}
