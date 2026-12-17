import {
  type MeasurementValues,
  measurementValues,
  primaryValue,
  wallArea,
  wallHeight,
} from "./measure";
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
  /** Net wall area of a wall group, null otherwise or without a scale. */
  wallArea: number | null;
  lines: MeasurementLine[];
}

/** Totals of one group: in meters for lengths, square meters for areas. */
export interface GroupReport {
  group: Group;
  total: number;
  /** Net wall area, square meters, for a length group with a height; null otherwise. */
  wallArea: number | null;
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
      values: measurementValues(measurement, pagesById.get(measurement.pageId), group),
      index: i + 1,
    }));
    const isWall = wallHeight(group) != null;
    const sum = (values: (number | null)[]) => values.reduce<number>((a, v) => a + (v ?? 0), 0);
    const pages: PageSection[] = project.pages
      .map((page) => {
        const pageLines = lines.filter((l) => l.measurement.pageId === page.id);
        const scaled = pageLines.map((l) => primaryValue(l.values)).filter((v) => v != null);
        return {
          page,
          lines: pageLines,
          total: page.scale ? scaled.reduce((a, b) => a + b, 0) : null,
          wallArea: isWall && page.scale ? sum(pageLines.map((l) => wallArea(l.values))) : null,
        };
      })
      .filter((section) => section.lines.length > 0);
    const values = lines.map((l) => primaryValue(l.values));
    return {
      group,
      total: sum(values),
      wallArea: isWall ? sum(lines.map((l) => wallArea(l.values))) : null,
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
    `Hauteur (${unit})`,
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
        const head = [section.page.name, groupReport.group.name, measurementTitle(line)];
        if (v.kind === "area") {
          rows.push([
            ...head,
            "Surface",
            "",
            "",
            num(v.grossArea, true),
            num(v.deductedArea, true),
            num(v.netArea, true),
            num(v.perimeter, false),
          ]);
        } else if (v.wall) {
          rows.push([
            ...head,
            "Mur",
            num(v.length, false),
            num(v.wall.height, false),
            num(v.wall.grossArea, true),
            num(v.wall.openingsArea, true),
            num(v.wall.netArea, true),
            "",
          ]);
        } else {
          rows.push([...head, "Longueur", num(v.length, false), "", "", "", "", ""]);
        }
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
    `Hauteur (${unit})`,
    "",
    "",
    `Surface nette (${unit}²)`,
    "Sans échelle",
  ]);
  for (const g of report) {
    const isArea = g.group.kind === "area";
    const height = wallHeight(g.group);
    rows.push([
      "",
      g.group.name,
      String(g.count),
      isArea ? "Surface" : height == null ? "Longueur" : "Mur",
      isArea ? "" : num(g.total, false),
      num(height, false),
      "",
      "",
      isArea ? num(g.total, true) : num(g.wallArea, true),
      g.unscaledCount ? String(g.unscaledCount) : "",
    ]);
  }
  return `﻿${rows.map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
}
