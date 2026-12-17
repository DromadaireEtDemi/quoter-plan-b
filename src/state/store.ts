import { create } from "zustand";
import { emptyProject, type MeasureKind, type Project } from "../core/model";
import { addGroup, createGroup } from "../core/ops";
import type { View } from "../editor/view";

export type ToolId =
  "select" | "hand" | "distance" | "length" | "area" | "rectangle" | "deduction" | "calibrate";

/** Kind of measurement a drawing tool creates. */
export const TOOL_KIND: Partial<Record<ToolId, MeasureKind>> = {
  distance: "length",
  length: "length",
  area: "area",
  rectangle: "area",
};

export interface VertexRef {
  /** -1 for the outline, n for the n-th deduction. */
  ring: number;
  index: number;
}

export interface Selection {
  measurementId: string;
  vertex?: VertexRef;
}

const HISTORY_LIMIT = 200;

export type ToggleFlag = "ortho" | "snap" | "snapPlan" | "showLabels";

export interface EditorState {
  project: Project;
  /** Original plan files, by document id. Kept out of the undo history. */
  files: Map<string, Uint8Array>;
  past: Project[];
  future: Project[];
  /** Project as last opened or saved, to detect unsaved changes. */
  savedProject: Project;
  filePath: string | null;
  fileName: string | null;

  currentPageId: string | null;
  views: Record<string, View>;
  tool: ToolId;
  selection: Selection | null;
  activeGroup: Partial<Record<MeasureKind, string>>;
  ortho: boolean;
  snap: boolean;
  /** Snapping to the line work of PDF plans. */
  snapPlan: boolean;
  showLabels: boolean;
  deductionShape: "polygon" | "rectangle";
  /** Reference dimension waiting for its real length. */
  pendingCalibration: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null;
  scaleDialogOpen: boolean;
  busy: string | null;
  /** Size of the plan viewport, in CSS pixels. */
  viewport: { width: number; height: number };
  /** Project before the drag in progress, committed to history when the drag ends. */
  gestureStart: Project | null;

  commit(update: (project: Project) => Project): void;
  beginGesture(): void;
  updateGesture(update: (project: Project) => Project): void;
  endGesture(): void;
  undo(): void;
  redo(): void;
  /** Replaces the whole document state (new or opened project). */
  reset(
    project: Project,
    files: Map<string, Uint8Array>,
    file: { path: string | null; name: string | null },
  ): void;
  markSaved(file: { path: string | null; name: string }): void;

  setPage(pageId: string | null): void;
  setView(pageId: string, view: View): void;
  setTool(tool: ToolId): void;
  select(selection: Selection | null): void;
  setActiveGroup(kind: MeasureKind, groupId: string): void;
  /** Group that receives new measurements of `kind`, created when missing. */
  ensureGroup(project: Project, kind: MeasureKind): { project: Project; groupId: string };
  toggle(flag: ToggleFlag): void;
  set(partial: Partial<EditorState>): void;
}

/** Keeps the selection and current page valid after the project changed. */
function sanitize(state: EditorState, project: Project): Partial<EditorState> {
  const selection =
    state.selection && project.measurements.some((m) => m.id === state.selection?.measurementId)
      ? state.selection
      : null;
  const currentPageId =
    state.currentPageId && project.pages.some((p) => p.id === state.currentPageId)
      ? state.currentPageId
      : (project.pages[0]?.id ?? null);
  return { selection, currentPageId };
}

export const useEditor = create<EditorState>()((set, get) => ({
  project: emptyProject(),
  files: new Map(),
  past: [],
  future: [],
  savedProject: emptyProject(),
  filePath: null,
  fileName: null,
  currentPageId: null,
  views: {},
  tool: "select",
  selection: null,
  activeGroup: {},
  ortho: false,
  snap: true,
  snapPlan: true,
  showLabels: true,
  deductionShape: "polygon",
  pendingCalibration: null,
  scaleDialogOpen: false,
  busy: null,
  viewport: { width: 0, height: 0 },
  gestureStart: null,

  commit(update) {
    const state = get();
    const next = update(state.project);
    if (next === state.project) return;
    set({
      project: next,
      past: [...state.past, state.project].slice(-HISTORY_LIMIT),
      future: [],
      ...sanitize(state, next),
    });
  },

  beginGesture() {
    set({ gestureStart: get().project });
  },

  updateGesture(update) {
    const state = get();
    const next = update(state.project);
    if (next !== state.project) set({ project: next });
  },

  endGesture() {
    const state = get();
    const start = state.gestureStart;
    if (!start) return;
    if (start === state.project) {
      set({ gestureStart: null });
      return;
    }
    set({
      gestureStart: null,
      past: [...state.past, start].slice(-HISTORY_LIMIT),
      future: [],
    });
  },

  undo() {
    const state = get();
    const previous = state.past[state.past.length - 1];
    if (!previous || state.gestureStart) return;
    set({
      project: previous,
      past: state.past.slice(0, -1),
      future: [state.project, ...state.future],
      ...sanitize(state, previous),
    });
  },

  redo() {
    const state = get();
    const next = state.future[0];
    if (!next || state.gestureStart) return;
    set({
      project: next,
      past: [...state.past, state.project],
      future: state.future.slice(1),
      ...sanitize(state, next),
    });
  },

  reset(project, files, file) {
    set({
      project,
      savedProject: project,
      files,
      past: [],
      future: [],
      filePath: file.path,
      fileName: file.name,
      currentPageId: project.pages[0]?.id ?? null,
      views: {},
      selection: null,
      activeGroup: {},
      pendingCalibration: null,
      scaleDialogOpen: false,
      gestureStart: null,
      tool: "select",
    });
  },

  markSaved(file) {
    set({ savedProject: get().project, filePath: file.path, fileName: file.name });
  },

  setPage(pageId) {
    set({ currentPageId: pageId, selection: null, pendingCalibration: null });
  },

  setView(pageId, view) {
    set({ views: { ...get().views, [pageId]: view } });
  },

  setTool(tool) {
    const state = get();
    const keepSelection = tool === "select" || tool === "deduction" || tool === "hand";
    set({ tool, selection: keepSelection ? state.selection : null, pendingCalibration: null });
  },

  select(selection) {
    const state = get();
    const measurement = selection
      ? state.project.measurements.find((m) => m.id === selection.measurementId)
      : undefined;
    set({
      selection,
      activeGroup: measurement
        ? { ...state.activeGroup, [measurement.kind]: measurement.groupId }
        : state.activeGroup,
    });
  },

  setActiveGroup(kind, groupId) {
    set({ activeGroup: { ...get().activeGroup, [kind]: groupId } });
  },

  ensureGroup(project, kind) {
    const active = get().activeGroup[kind];
    if (active && project.groups.some((g) => g.id === active && g.kind === kind)) {
      return { project, groupId: active };
    }
    const existing = project.groups.find((g) => g.kind === kind);
    if (existing) {
      get().setActiveGroup(kind, existing.id);
      return { project, groupId: existing.id };
    }
    const group = createGroup(project, kind);
    get().setActiveGroup(kind, group.id);
    return { project: addGroup(project, group), groupId: group.id };
  },

  toggle(flag) {
    set({ [flag]: !get()[flag] } as Partial<EditorState>);
  },

  set(partial) {
    set(partial);
  },
}));

export function isDirty(state: Pick<EditorState, "project" | "savedProject">): boolean {
  return state.project !== state.savedProject;
}

export function currentPage(state: Pick<EditorState, "project" | "currentPageId">) {
  return state.project.pages.find((p) => p.id === state.currentPageId);
}
