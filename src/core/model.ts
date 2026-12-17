import type { Point } from "./geometry";
import { DEFAULT_DISPLAY, type DisplaySettings, type LengthUnit } from "./units";

export type Rotation = 0 | 90 | 180 | 270;

export type ScaleSource =
  | { kind: "calibration"; p1: Point; p2: Point; realLength: number; unit: LengthUnit }
  | { kind: "ratio"; ratio: number }
  | { kind: "copy"; fromPageId: string };

/** Page scale: real meters per plan unit. */
export interface PageScale {
  metersPerUnit: number;
  source: ScaleSource;
}

export type DocumentKind = "pdf" | "image";

/** A source file embedded in the project. */
export interface PlanDocument {
  id: string;
  fileName: string;
  mimeType: string;
  kind: DocumentKind;
}

/**
 * One measurable page. Plan units are PDF points (1/72 in) for PDF pages and pixels for
 * images; `width` and `height` are the page size at rotation 0.
 */
export interface Page {
  id: string;
  documentId: string;
  pageIndex: number;
  name: string;
  width: number;
  height: number;
  rotation: Rotation;
  scale: PageScale | null;
}

export type MeasureKind = "length" | "area";

/** Measurements of one kind sharing a name and a colour, across pages. */
export interface Group {
  id: string;
  name: string;
  color: string;
  kind: MeasureKind;
  visible: boolean;
  /**
   * Wall height in meters, for length groups only: each length of the group then also
   * gives a wall area (length x height, minus its openings).
   */
  height?: number;
}

/** Identical openings (doors, windows) deducted from a wall area; sizes in meters. */
export interface Opening {
  id: string;
  label: string;
  count: number;
  width: number;
  height: number;
}

interface MeasurementBase {
  id: string;
  pageId: string;
  groupId: string;
  label: string;
  points: Point[];
}

/** Open polyline (two points for a plain distance). */
export interface LengthMeasurement extends MeasurementBase {
  kind: "length";
  /** Deducted from the wall area when the group has a height. */
  openings?: Opening[];
}

/** Closed polygon with optional deductions. */
export interface AreaMeasurement extends MeasurementBase {
  kind: "area";
  deductions: Point[][];
}

export type Measurement = LengthMeasurement | AreaMeasurement;

export const PROJECT_VERSION = 1;

export interface Project {
  version: typeof PROJECT_VERSION;
  name: string;
  display: DisplaySettings;
  documents: PlanDocument[];
  pages: Page[];
  groups: Group[];
  measurements: Measurement[];
}

export function emptyProject(name = "Sans titre"): Project {
  return {
    version: PROJECT_VERSION,
    name,
    display: { ...DEFAULT_DISPLAY },
    documents: [],
    pages: [],
    groups: [],
    measurements: [],
  };
}

/** Minimum number of points of a finished measurement. */
export function minPoints(kind: MeasureKind): number {
  return kind === "area" ? 3 : 2;
}

/** Page size as displayed, once its rotation is applied. */
export function rotatedSize(page: Page): { width: number; height: number } {
  return page.rotation === 90 || page.rotation === 270
    ? { width: page.height, height: page.width }
    : { width: page.width, height: page.height };
}
