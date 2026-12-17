import { nanoid } from "nanoid";
import type { Point } from "./geometry";
import {
  type Group,
  type MeasureKind,
  type Measurement,
  minPoints,
  type Opening,
  type Page,
  type PageScale,
  type Project,
  type Rotation,
} from "./model";

/** Pure, immutable edits of a project. */

export const newId = (): string => nanoid(12);

/** Distinct colours, assigned to new groups in turn. */
export const GROUP_COLORS = [
  "#e6194b",
  "#3cb44b",
  "#4363d8",
  "#f58231",
  "#911eb4",
  "#0fa3b1",
  "#f032e6",
  "#9a6324",
  "#808000",
  "#000075",
];

export function nextGroupColor(project: Project): string {
  return GROUP_COLORS[project.groups.length % GROUP_COLORS.length];
}

export function defaultGroupName(project: Project, kind: MeasureKind): string {
  return uniqueGroupName(project, kind === "area" ? "Surfaces" : "Longueurs");
}

/** `base`, or `base 2`, `base 3`… when the name is taken. */
export function uniqueGroupName(project: Project, base: string): string {
  const names = new Set(project.groups.map((g) => g.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function createGroup(project: Project, kind: MeasureKind, name?: string): Group {
  return {
    id: newId(),
    name: name ?? defaultGroupName(project, kind),
    color: nextGroupColor(project),
    kind,
    visible: true,
  };
}

/** Usual ceiling height of a dwelling, in meters. */
export const DEFAULT_WALL_HEIGHT = 2.5;

/** Length group whose measurements also give wall areas. */
export function createWallGroup(project: Project): Group {
  return {
    ...createGroup(project, "length", uniqueGroupName(project, "Murs")),
    height: DEFAULT_WALL_HEIGHT,
  };
}

export function addGroup(project: Project, group: Group): Project {
  return { ...project, groups: [...project.groups, group] };
}

export function updateGroup(
  project: Project,
  id: string,
  patch: Partial<Omit<Group, "id" | "kind">>,
): Project {
  return { ...project, groups: project.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) };
}

/** Removes a group and its measurements. */
export function removeGroup(project: Project, id: string): Project {
  return {
    ...project,
    groups: project.groups.filter((g) => g.id !== id),
    measurements: project.measurements.filter((m) => m.groupId !== id),
  };
}

export function addMeasurement(project: Project, measurement: Measurement): Project {
  if (measurement.points.length < minPoints(measurement.kind)) return project;
  return { ...project, measurements: [...project.measurements, measurement] };
}

export function updateMeasurement(
  project: Project,
  id: string,
  update: (m: Measurement) => Measurement,
): Project {
  return {
    ...project,
    measurements: project.measurements.map((m) => (m.id === id ? update(m) : m)),
  };
}

export function removeMeasurement(project: Project, id: string): Project {
  return { ...project, measurements: project.measurements.filter((m) => m.id !== id) };
}

/** Moves a measurement to another group of the same kind. */
export function moveToGroup(project: Project, measurementId: string, groupId: string): Project {
  const group = project.groups.find((g) => g.id === groupId);
  return updateMeasurement(project, measurementId, (m) =>
    group && group.kind === m.kind ? { ...m, groupId } : m,
  );
}

/**
 * Ring addressed by a vertex reference: -1 is the outline, n >= 0 the n-th deduction.
 */
export type RingIndex = number;

export function ringOf(m: Measurement, ring: RingIndex): Point[] | undefined {
  if (ring === -1) return m.points;
  return m.kind === "area" ? m.deductions[ring] : undefined;
}

function withRing(m: Measurement, ring: RingIndex, points: Point[]): Measurement {
  if (ring === -1) return { ...m, points };
  if (m.kind !== "area") return m;
  return { ...m, deductions: m.deductions.map((d, i) => (i === ring ? points : d)) };
}

function ringMinPoints(m: Measurement, ring: RingIndex): number {
  return ring === -1 ? minPoints(m.kind) : 3;
}

export function moveVertex(m: Measurement, ring: RingIndex, index: number, to: Point): Measurement {
  const points = ringOf(m, ring);
  if (!points || index < 0 || index >= points.length) return m;
  return withRing(
    m,
    ring,
    points.map((p, i) => (i === index ? { ...to } : p)),
  );
}

/** Inserts a vertex before `index` (use the ring length to append). */
export function insertVertex(
  m: Measurement,
  ring: RingIndex,
  index: number,
  at: Point,
): Measurement {
  const points = ringOf(m, ring);
  if (!points) return m;
  return withRing(m, ring, [...points.slice(0, index), { ...at }, ...points.slice(index)]);
}

/** Removes a vertex unless the ring would fall under its minimum size. */
export function removeVertex(m: Measurement, ring: RingIndex, index: number): Measurement {
  const points = ringOf(m, ring);
  if (!points || points.length <= ringMinPoints(m, ring)) return m;
  return withRing(
    m,
    ring,
    points.filter((_, i) => i !== index),
  );
}

export function translateMeasurement(m: Measurement, dx: number, dy: number): Measurement {
  const shift = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
  const moved = { ...m, points: m.points.map(shift) };
  return m.kind === "area"
    ? { ...moved, kind: "area", deductions: m.deductions.map((d) => d.map(shift)) }
    : moved;
}

export function addDeduction(m: Measurement, ring: Point[]): Measurement {
  if (m.kind !== "area" || ring.length < 3) return m;
  return { ...m, deductions: [...m.deductions, ring] };
}

export function removeDeduction(m: Measurement, index: number): Measurement {
  if (m.kind !== "area") return m;
  return { ...m, deductions: m.deductions.filter((_, i) => i !== index) };
}

/** Typical openings, sizes in meters. */
export const OPENING_PRESETS = {
  door: { label: "Porte", width: 0.9, height: 2.15 },
  window: { label: "Fenêtre", width: 1.2, height: 1.25 },
} as const;

export function createOpening(preset: Pick<Opening, "label" | "width" | "height">): Opening {
  return { id: newId(), count: 1, ...preset };
}

/** Applies `update` to the openings of a length measurement; areas are left as they are. */
export function updateOpenings(
  m: Measurement,
  update: (openings: Opening[]) => Opening[],
): Measurement {
  return m.kind === "length" ? { ...m, openings: update(m.openings ?? []) } : m;
}

export function updatePage(
  project: Project,
  id: string,
  patch: Partial<Omit<Page, "id">>,
): Project {
  return { ...project, pages: project.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function rotatePage(project: Project, id: string, quarterTurns: 1 | -1): Project {
  const page = project.pages.find((p) => p.id === id);
  if (!page) return project;
  const rotation = (((page.rotation + quarterTurns * 90) % 360) + 360) % 360;
  return updatePage(project, id, { rotation: rotation as Rotation });
}

export function setPageScale(project: Project, id: string, scale: PageScale | null): Project {
  return updatePage(project, id, { scale });
}

/** Copies the scale of `fromId` to the pages listed in `toIds`. */
export function copyScale(project: Project, fromId: string, toIds: readonly string[]): Project {
  const source = project.pages.find((p) => p.id === fromId)?.scale;
  if (!source) return project;
  const targets = new Set(toIds);
  return {
    ...project,
    pages: project.pages.map((p) =>
      targets.has(p.id) && p.id !== fromId
        ? {
            ...p,
            scale: {
              metersPerUnit: source.metersPerUnit,
              source: { kind: "copy", fromPageId: fromId },
            },
          }
        : p,
    ),
  };
}

/** Removes a page, its measurements, and its document once no page uses it. */
export function removePage(project: Project, id: string): Project {
  const page = project.pages.find((p) => p.id === id);
  if (!page) return project;
  const pages = project.pages.filter((p) => p.id !== id);
  const documentStillUsed = pages.some((p) => p.documentId === page.documentId);
  return {
    ...project,
    pages,
    documents: documentStillUsed
      ? project.documents
      : project.documents.filter((d) => d.id !== page.documentId),
    measurements: project.measurements.filter((m) => m.pageId !== id),
  };
}
