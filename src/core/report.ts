import { type MeasurementValues, measurementValues, primaryValue } from "./measure";
import type { Group, Measurement, Page, Project } from "./model";
import { formatNumber, fromMeters, fromSquareMeters } from "./units";

export interface MeasurementLine {
  measurement: Measurement;
  values: MeasurementValues;
  /** Position of the measurement in its group, from 1, used when it has no label. */
  index: number;
}

export interface PageSection {
  page: Page;
  total: number | null;
  lines: MeasurementLine[];
}

/** Totals of one group: in meters for lengths, square meters for areas. */
export interface GroupReport {
  group: Group;
  total: number;
  count: number;
  /** Measurements left out of the total because their page has no scale. */
  unscaledCount: number;
  pages: PageSection[];
}

export function measurementTitle(line: Pick<MeasurementLine, "measurement" | "index">): string {
  return (
    line.measurement.label.trim() ||
    `${line.measurement.kind === "area" ? "Surface" : "Longueur"} ${line.index}`
  );
}

/** Groups in project order, each with its pages in project order. */
export function buildReport(project: Project): GroupReport[] {
  const pagesById = new Map(project.pages.map((p) => [p.id, p]));
  return project.groups.map((group) => {
    const members = project.measurements.filter(
      (m) => m.groupId === group.id && pagesById.has(m.pageId),
    );
    const lines: MeasurementLine[] = members.map((measurement, i) => ({
      measurement,
      values: measurementValues(measurement, pagesById.get(measurement.pageId)),
      index: i + 1,
    }));
    const pages: PageSection[] = project.pages
      .map((page) => {
        const pageLines = lines.filter((l) => l.measurement.pageId === page.id);
        const scaled = pageLines.map((l) => primaryValue(l.values)).filter((v) => v != null);
        return {
          page,
          lines: pageLines,
          total: page.scale ? scaled.reduce((a, b) => a + b, 0) : null,
        };
      })
      .filter((section) => section.lines.length > 0);
    const values = lines.map((l) => primaryValue(l.values));
    return {
      group,
      total: values.reduce<number>((sum, v) => sum + (v ?? 0), 0),
      count: lines.length,
      unscaledCount: values.filter((v) => v == null).length,
      pages,
    };
  });
}

function csvCell(value: string): string {
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * CSV for Excel with French settings: UTF-8 BOM, semicolon separator, decimal comma.
 * One row per measurement, then one total row per group.
 */
export function reportToCsv(project: Project): string {
  const { lengthUnit: unit, decimals } = project.display;
  const num = (value: number | null, square: boolean): string =>
    value == null
      ? ""
      : formatNumber(
          square ? fromSquareMeters(value, unit) : fromMeters(value, unit),
          decimals,
          false,
        );
  const header = [
    "Page",
    "Groupe",
    "Mesure",
    "Type",
    `Longueur (${unit})`,
    `Surface brute (${unit}²)`,
    `Déductions (${unit}²)`,
    `Surface nette (${unit}²)`,
    `Périmètre (${unit})`,
  ];
  const rows: string[][] = [header];
  const report = buildReport(project);
  for (const groupReport of report) {
    for (const section of groupReport.pages) {
      for (const line of section.lines) {
        const v = line.values;
        rows.push([
          section.page.name,
          groupReport.group.name,
          measurementTitle(line),
          v.kind === "area" ? "Surface" : "Longueur",
          v.kind === "length" ? num(v.length, false) : "",
          v.kind === "area" ? num(v.grossArea, true) : "",
          v.kind === "area" ? num(v.deductedArea, true) : "",
          v.kind === "area" ? num(v.netArea, true) : "",
          v.kind === "area" ? num(v.perimeter, false) : "",
        ]);
      }
    }
  }
  rows.push([]);
  rows.push([
    "Totaux",
    "Groupe",
    "Nombre",
    "Type",
    `Longueur (${unit})`,
    "",
    "",
    `Surface nette (${unit}²)`,
    "Sans échelle",
  ]);
  for (const g of report) {
    const isArea = g.group.kind === "area";
    rows.push([
      "",
      g.group.name,
      String(g.count),
      isArea ? "Surface" : "Longueur",
      isArea ? "" : num(g.total, false),
      "",
      "",
      isArea ? num(g.total, true) : "",
      g.unscaledCount ? String(g.unscaledCount) : "",
    ]);
  }
  return `﻿${rows.map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
}
