import { describe, expect, it } from "vitest";
import { measurementValues } from "./measure";
import {
  type AreaMeasurement,
  emptyProject,
  type LengthMeasurement,
  type Page,
  type Project,
} from "./model";
import {
  addMeasurement,
  copyScale,
  insertVertex,
  removePage,
  removeVertex,
  rotatePage,
  translateMeasurement,
} from "./ops";
import { ProjectFileError, packProject, unpackProject } from "./projectFile";
import { buildReport, reportToCsv } from "./report";
import {
  formatRatio,
  PDF_UNIT_METERS,
  pdfRatioFromScale,
  scaleFromCalibration,
  scaleFromPdfRatio,
} from "./scale";
import { formatArea, formatLength, parseDecimal, toMeters } from "./units";

const page = (id: string, metersPerUnit: number | null): Page => ({
  id,
  documentId: "doc",
  pageIndex: 0,
  name: `Page ${id}`,
  width: 1000,
  height: 800,
  rotation: 0,
  scale: metersPerUnit == null ? null : { metersPerUnit, source: { kind: "ratio", ratio: 1 } },
});

const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

function sampleProject(): Project {
  const project = emptyProject("Test");
  project.documents = [
    { id: "doc", fileName: "plan.pdf", mimeType: "application/pdf", kind: "pdf" },
  ];
  project.pages = [page("p1", 0.01), page("p2", null)];
  project.groups = [
    { id: "g-area", name: "Sols", color: "#f00", kind: "area", visible: true },
    { id: "g-len", name: "Murs", color: "#00f", kind: "length", visible: true },
  ];
  const floor: AreaMeasurement = {
    id: "m1",
    kind: "area",
    pageId: "p1",
    groupId: "g-area",
    label: "Séjour",
    points: rect(0, 0, 1000, 500),
    deductions: [rect(100, 100, 100, 100)],
  };
  const wall: LengthMeasurement = {
    id: "m2",
    kind: "length",
    pageId: "p1",
    groupId: "g-len",
    label: "",
    points: [
      { x: 0, y: 0 },
      { x: 300, y: 400 },
    ],
  };
  const unscaled: LengthMeasurement = { ...wall, id: "m3", pageId: "p2" };
  project.measurements = [floor, wall, unscaled];
  return project;
}

describe("units", () => {
  it("formats with a decimal comma and the chosen unit", () => {
    expect(formatLength(12.345, { lengthUnit: "m", decimals: 2 })).toBe("12,35 m");
    expect(formatLength(1.5, { lengthUnit: "cm", decimals: 0 })).toBe("150 cm");
    expect(formatArea(2, { lengthUnit: "cm", decimals: 0 }).replace(/\s/g, " ")).toBe("20 000 cm²");
    expect(formatLength(null, { lengthUnit: "m", decimals: 2 })).toBe("—");
  });

  it("parses user input", () => {
    expect(parseDecimal("3,5")).toBe(3.5);
    expect(parseDecimal(" 1 234.5 ")).toBe(1234.5);
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal("")).toBeNull();
    expect(toMeters(250, "cm")).toBe(2.5);
  });
});

describe("scale", () => {
  it("derives meters per unit from a known dimension", () => {
    expect(scaleFromCalibration({ x: 0, y: 0 }, { x: 300, y: 400 }, 5)).toBeCloseTo(0.01);
  });

  it("rejects a zero-length reference", () => {
    expect(() => scaleFromCalibration({ x: 1, y: 1 }, { x: 1, y: 1 }, 5)).toThrow();
  });

  it("converts PDF ratios both ways", () => {
    const k = scaleFromPdfRatio(100);
    expect(k).toBeCloseTo(PDF_UNIT_METERS * 100);
    expect(pdfRatioFromScale(k)).toBeCloseTo(100);
    expect(formatRatio(100.02)).toBe("1:100");
    expect(formatRatio(100.2)).toBe("1:100,2");
    expect(formatRatio(98.4)).toBe("1:98,4");
  });

  it("measures 10 m on a 100 mm line drawn at 1:100", () => {
    const k = scaleFromPdfRatio(100);
    const mm100 = (100 / 25.4) * 72;
    const values = measurementValues(
      {
        id: "x",
        kind: "length",
        pageId: "p",
        groupId: "g",
        label: "",
        points: [
          { x: 0, y: 0 },
          { x: mm100, y: 0 },
        ],
      },
      { scale: { metersPerUnit: k, source: { kind: "ratio", ratio: 100 } } },
    );
    expect(values.kind === "length" && values.length).toBeCloseTo(10);
  });
});

describe("measurement values and report", () => {
  it("computes area values in square meters", () => {
    const p = sampleProject();
    const values = measurementValues(p.measurements[0], p.pages[0]);
    expect(values.kind).toBe("area");
    if (values.kind !== "area") return;
    expect(values.grossArea).toBeCloseTo(50);
    expect(values.deductedArea).toBeCloseTo(1);
    expect(values.netArea).toBeCloseTo(49);
    expect(values.perimeter).toBeCloseTo(30);
  });

  it("returns null values without a scale", () => {
    const p = sampleProject();
    const values = measurementValues(p.measurements[2], p.pages[1]);
    expect(values).toEqual({ kind: "length", length: null, wall: null });
  });

  it("totals groups and flags unscaled measurements", () => {
    const report = buildReport(sampleProject());
    const floors = report.find((g) => g.group.id === "g-area");
    const walls = report.find((g) => g.group.id === "g-len");
    expect(floors?.total).toBeCloseTo(49);
    expect(walls?.total).toBeCloseTo(5);
    expect(walls?.count).toBe(2);
    expect(walls?.unscaledCount).toBe(1);
    expect(walls?.pages.map((s) => s.total)).toEqual([expect.closeTo(5), null]);
  });

  it("exports an Excel-friendly CSV", () => {
    const csv = reportToCsv(sampleProject());
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("Surface nette (m²)");
    expect(lines).toContain("Page p1;Sols;Séjour;Surface;;;50,00;1,00;49,00;30,00");
    expect(lines).toContain("Page p1;Murs;Longueur 1;Longueur;5,00;;;;;");
    expect(lines).toContain(";Murs;2;Longueur;5,00;;;;;1");
  });
});

describe("ops", () => {
  it("refuses measurements with too few points", () => {
    const p = emptyProject();
    const next = addMeasurement(p, {
      id: "a",
      kind: "area",
      pageId: "p",
      groupId: "g",
      label: "",
      points: rect(0, 0, 1, 1).slice(0, 2),
      deductions: [],
    });
    expect(next).toBe(p);
  });

  it("keeps a minimum number of vertices", () => {
    const m = sampleProject().measurements[1];
    expect(removeVertex(m, -1, 0)).toBe(m);
    const longer = insertVertex(m, -1, 1, { x: 5, y: 5 });
    expect(longer.points).toHaveLength(3);
    expect(removeVertex(longer, -1, 1).points).toEqual(m.points);
  });

  it("moves deductions with their surface", () => {
    const moved = translateMeasurement(sampleProject().measurements[0], 10, 5);
    expect(moved.kind === "area" && moved.deductions[0][0]).toEqual({ x: 110, y: 105 });
  });

  it("rotates pages by quarter turns", () => {
    let p = sampleProject();
    p = rotatePage(p, "p1", -1);
    expect(p.pages[0].rotation).toBe(270);
    p = rotatePage(rotatePage(p, "p1", 1), "p1", 1);
    expect(p.pages[0].rotation).toBe(90);
  });

  it("copies a scale to other pages", () => {
    const p = copyScale(sampleProject(), "p1", ["p2"]);
    expect(p.pages[1].scale?.metersPerUnit).toBe(0.01);
  });

  it("removes a page with its measurements and orphan document", () => {
    let p = removePage(sampleProject(), "p2");
    expect(p.measurements.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(p.documents).toHaveLength(1);
    p = removePage(p, "p1");
    expect(p.documents).toHaveLength(0);
  });
});

describe("project file", () => {
  it("round-trips a project with its plan files", () => {
    const project = sampleProject();
    const files = new Map([["doc", new Uint8Array([37, 80, 68, 70])]]);
    const restored = unpackProject(packProject(project, files));
    expect(restored.project).toEqual(project);
    expect(Array.from(restored.files.get("doc") ?? [])).toEqual([37, 80, 68, 70]);
  });

  it("rejects files that are not projects", () => {
    expect(() => unpackProject(new Uint8Array([1, 2, 3]))).toThrow(ProjectFileError);
  });

  it("refuses to save a project whose plan file is missing", () => {
    expect(() => packProject(sampleProject(), new Map())).toThrow(ProjectFileError);
  });
});
