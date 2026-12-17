import { deductedArea, polygonPerimeter, polylineLength } from "./geometry";
import type { Group, Measurement, Opening, Page } from "./model";

/** Wall area of a length measured in a group that has a height. */
export interface WallValues {
  height: number;
  grossArea: number | null;
  openingsArea: number;
  netArea: number | null;
}

/**
 * Real-world values of a measurement, in meters and square meters. Every value that depends
 * on the plan is null when the page has no scale.
 */
export type MeasurementValues =
  | { kind: "length"; length: number | null; wall: WallValues | null }
  | {
      kind: "area";
      grossArea: number | null;
      deductedArea: number | null;
      netArea: number | null;
      perimeter: number | null;
    };

/** Wall height of a group, or null when its lengths are plain lengths. */
export function wallHeight(group: Pick<Group, "kind" | "height"> | undefined): number | null {
  return group?.kind === "length" && group.height != null && group.height > 0 ? group.height : null;
}

export function openingsArea(openings: readonly Opening[] | undefined): number {
  return (openings ?? []).reduce((sum, o) => sum + o.count * o.width * o.height, 0);
}

export function measurementValues(
  measurement: Measurement,
  page: Pick<Page, "scale"> | undefined,
  group?: Pick<Group, "kind" | "height">,
): MeasurementValues {
  const k = page?.scale?.metersPerUnit ?? null;
  if (measurement.kind === "length") {
    const length = k == null ? null : polylineLength(measurement.points) * k;
    const height = wallHeight(group);
    if (height == null) return { kind: "length", length, wall: null };
    const grossArea = length == null ? null : length * height;
    const deducted = openingsArea(measurement.openings);
    return {
      kind: "length",
      length,
      wall: {
        height,
        grossArea,
        openingsArea: deducted,
        netArea: grossArea == null ? null : Math.max(0, grossArea - deducted),
      },
    };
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

/** Net wall area of a length in a wall group, else null. */
export function wallArea(values: MeasurementValues): number | null {
  return values.kind === "length" ? (values.wall?.netArea ?? null) : null;
}
