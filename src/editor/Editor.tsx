import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  closestPointOnSegment,
  constrainAngle,
  distance,
  type Point,
  polylineLength,
  shoelaceArea,
} from "../core/geometry";
import type { Measurement, Page } from "../core/model";
import {
  addDeduction,
  addMeasurement,
  insertVertex,
  moveVertex,
  newId,
  translateMeasurement,
  updateMeasurement,
} from "../core/ops";
import { type PlanSnapKind, type SegmentSet, snapAlongRay, snapToSegments } from "../core/snap";
import { formatArea, formatLength } from "../core/units";
import { PlanLayer } from "../plan/PlanLayer";
import { loadPlanSegments } from "../plan/planSegments";
import { currentPage, type ToolId, useEditor } from "../state/store";
import { LabelsLayer } from "./LabelsLayer";
import { ShapesLayer } from "./ShapesLayer";
import { apply, fitView, invert, type Matrix, type View, viewMatrix, zoomAt } from "./view";

const SNAP_RADIUS = 10;
const CLOSE_RADIUS = 10;
const DRAG_THRESHOLD = 4;
const EDGE_RADIUS = 8;
/** Plan snapping reach, in screen pixels: corners, then any point of a line. */
const PLAN_CORNER_RADIUS = 8;
const PLAN_LINE_RADIUS = 6;
/** Plan segments shorter than this on screen are ignored (hatching, small marks). */
const PLAN_MIN_SEGMENT = 4;

/** Tools defined by two points: the second click, or the end of a drag, finishes them. */
const TWO_POINT_TOOLS: ReadonlySet<ToolId> = new Set(["distance", "rectangle", "calibrate"]);

interface Draft {
  tool: ToolId;
  points: Point[];
  /** Surface receiving the deduction being drawn. */
  targetId?: string;
}

interface Cursor {
  screen: Point;
  plan: Point;
  snapped: boolean;
  /** What the point snapped to: a measurement vertex, or the plan's line work. */
  snapKind?: "vertex" | PlanSnapKind;
  /** Plan segments under the snapped point, for highlighting. */
  segments?: number[];
}

/** Line work of a PDF page, loaded once plan snapping is on; null for images. */
function usePlanSegments(page: Page, enabled: boolean): SegmentSet | null {
  const [loaded, setLoaded] = useState<{ pageId: string; set: SegmentSet | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadPlanSegments(page.documentId, page.pageIndex)
      .then((set) => {
        if (!cancelled) setLoaded({ pageId: page.id, set });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ pageId: page.id, set: null });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, page.id, page.documentId, page.pageIndex]);
  return enabled && loaded?.pageId === page.id ? loaded.set : null;
}

type Drag =
  | { type: "pan"; start: Point; view: View }
  | { type: "vertex"; measurementId: string; ring: number; index: number }
  | { type: "move"; last: Point; measurementId: string }
  | { type: "press"; downScreen: Point };

const isTwoPoint = (draft: Draft, deductionShape: string): boolean =>
  TWO_POINT_TOOLS.has(draft.tool) || (draft.tool === "deduction" && deductionShape === "rectangle");

function minDraftPoints(tool: ToolId): number {
  return tool === "length" ? 2 : 3;
}

/** Axis-aligned rectangle on screen through two opposite corners, back in plan units. */
function rectangleCorners(a: Point, b: Point, matrix: Matrix): Point[] {
  const inverse = invert(matrix);
  const sa = apply(matrix, a);
  const sb = apply(matrix, b);
  return [sa, { x: sb.x, y: sa.y }, sb, { x: sa.x, y: sb.y }].map((p) => apply(inverse, p));
}

function rings(m: Measurement): Point[][] {
  return m.kind === "area" ? [m.points, ...m.deductions] : [m.points];
}

const HINTS: Partial<Record<ToolId, string>> = {
  select:
    "Cliquez une mesure pour la sélectionner, glissez ses sommets ; double-clic sur un bord pour ajouter un sommet.",
  hand: "Glissez pour déplacer le plan.",
  distance: "Distance : cliquez les deux extrémités (ou glissez).",
  length: "Longueur : cliquez chaque point ; double-clic, Entrée ou clic droit pour terminer.",
  area: "Surface : cliquez chaque angle ; cliquez le premier point, double-clic ou Entrée pour fermer.",
  rectangle: "Rectangle : cliquez deux angles opposés (ou glissez).",
  deduction: "Déduction : tracez la zone à retirer dans la surface sélectionnée.",
  calibrate: "Échelle : cliquez les deux extrémités d'une cote connue, la plus longue possible.",
};

export function Editor() {
  const page = useEditor(currentPage);
  if (!page) return <EmptyEditor />;
  return <PageEditor key={page.id} page={page} />;
}

function EmptyEditor() {
  return (
    <div className="editor editor-empty">
      <div className="empty-card">
        <h2>Aucun plan ouvert</h2>
        <p>Ajoutez un plan (PDF ou image) ou ouvrez un projet, ou déposez les fichiers ici.</p>
      </div>
    </div>
  );
}

function PageEditor({ page }: { page: Page }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const storedView = useEditor((s) => s.views[page.id]);
  const tool = useEditor((s) => s.tool);
  const allMeasurements = useEditor((s) => s.project.measurements);
  const groupList = useEditor((s) => s.project.groups);
  const display = useEditor((s) => s.project.display);
  const selection = useEditor((s) => s.selection);
  const showLabels = useEditor((s) => s.showLabels);
  const deductionShape = useEditor((s) => s.deductionShape);
  const snapPlan = useEditor((s) => s.snapPlan);
  const planSegments = usePlanSegments(page, snapPlan);
  const planSegmentsRef = useRef(planSegments);
  planSegmentsRef.current = planSegments;

  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const setDraft = useCallback((next: Draft | null) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const spaceRef = useRef(false);
  const [panning, setPanning] = useState(false);

  const measurements = useMemo(
    () => allMeasurements.filter((m) => m.pageId === page.id),
    [allMeasurements, page.id],
  );
  const groups = useMemo(() => new Map(groupList.map((g) => [g.id, g])), [groupList]);
  const visibleMeasurements = useMemo(
    () => measurements.filter((m) => groups.get(m.groupId)?.visible),
    [measurements, groups],
  );

  // Viewport size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: entry.contentRect.width, height: entry.contentRect.height };
      setSize(next);
      useEditor.getState().set({ viewport: next });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // First display of a page: fit it to the window.
  useEffect(() => {
    if (!storedView && size.width > 0 && size.height > 0) {
      useEditor.getState().setView(page.id, fitView(page, size.width, size.height));
    }
  }, [storedView, size, page]);

  const view =
    storedView ??
    (size.width ? fitView(page, size.width, size.height) : { zoom: 1, panX: 0, panY: 0 });
  const matrix = useMemo(() => viewMatrix(view, page), [view, page]);
  const matrixRef = useRef(matrix);
  matrixRef.current = matrix;

  // Drafts belong to a tool: switching tools drops them.
  useEffect(() => {
    if (draftRef.current && draftRef.current.tool !== tool) setDraft(null);
  }, [tool, setDraft]);

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = containerRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  /** Applies snapping and the ortho constraint to a screen position. */
  const resolvePoint = useCallback(
    (
      screen: Point,
      modifiers: { altKey: boolean; shiftKey: boolean },
      reference?: Point,
      exclude?: { measurementId: string; ring: number; index: number },
    ): Cursor => {
      const state = useEditor.getState();
      const m = matrixRef.current;
      if (state.snap && !modifiers.altKey) {
        let best: Point | null = null;
        let bestDistance = SNAP_RADIUS;
        const consider = (p: Point) => {
          const d = distance(apply(m, p), screen);
          if (d < bestDistance) {
            bestDistance = d;
            best = p;
          }
        };
        for (const measurement of visibleMeasurements) {
          rings(measurement).forEach((ring, r) => {
            ring.forEach((p, i) => {
              if (
                exclude &&
                exclude.measurementId === measurement.id &&
                exclude.ring === r - 1 &&
                exclude.index === i
              ) {
                return;
              }
              consider(p);
            });
          });
        }
        const pending = draftRef.current?.points ?? [];
        pending.slice(0, -1).forEach(consider);
        const snapped = best as Point | null;
        if (snapped) {
          return { screen: apply(m, snapped), plan: snapped, snapped: true, snapKind: "vertex" };
        }
      }
      const inverse = invert(m);
      const segments = state.snapPlan && !modifiers.altKey ? planSegmentsRef.current : null;
      const pixel = 1 / Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      const fromPlan = (hit: { point: Point; kind: PlanSnapKind; segments: number[] }): Cursor => ({
        screen: apply(m, hit.point),
        plan: hit.point,
        snapped: true,
        snapKind: hit.kind,
        segments: hit.segments,
      });
      if (reference && state.ortho !== modifiers.shiftKey) {
        const target = constrainAngle(apply(m, reference), screen);
        const plan = apply(inverse, target);
        const hit =
          segments &&
          snapAlongRay(
            segments,
            reference,
            plan,
            PLAN_CORNER_RADIUS * pixel,
            PLAN_MIN_SEGMENT * pixel,
          );
        return hit ? fromPlan(hit) : { screen: target, plan, snapped: false };
      }
      const plan = apply(inverse, screen);
      const hit =
        segments &&
        snapToSegments(segments, plan, {
          cornerRadius: PLAN_CORNER_RADIUS * pixel,
          lineRadius: PLAN_LINE_RADIUS * pixel,
          minLength: PLAN_MIN_SEGMENT * pixel,
        });
      return hit ? fromPlan(hit) : { screen, plan, snapped: false };
    },
    [visibleMeasurements],
  );

  const finishDraft = useCallback(
    (points: Point[]) => {
      const current = draftRef.current;
      setDraft(null);
      if (!current) return;
      const state = useEditor.getState();
      const m = matrixRef.current;
      const shapeOf = (pts: Point[]) =>
        current.tool === "rectangle" ||
        (current.tool === "deduction" && state.deductionShape === "rectangle")
          ? rectangleCorners(pts[0], pts[1], m)
          : pts;
      switch (current.tool) {
        case "calibrate":
          if (distance(points[0], points[1]) > 0) {
            state.set({ pendingCalibration: { p1: points[0], p2: points[1] } });
          }
          return;
        case "deduction": {
          const ring = shapeOf(points);
          if (!current.targetId || shoelaceArea(ring) === 0) return;
          const targetId = current.targetId;
          state.commit((project) =>
            updateMeasurement(project, targetId, (mm) => addDeduction(mm, ring)),
          );
          return;
        }
        case "distance":
        case "length":
        case "area":
        case "rectangle": {
          const kind = current.tool === "area" || current.tool === "rectangle" ? "area" : "length";
          const shape = shapeOf(points);
          if (kind === "area" ? shoelaceArea(shape) === 0 : polylineLength(shape) === 0) return;
          const id = newId();
          state.commit((project) => {
            const { project: withGroup, groupId } = useEditor.getState().ensureGroup(project, kind);
            const base = { id, pageId: page.id, groupId, label: "", points: shape };
            return addMeasurement(
              withGroup,
              kind === "area"
                ? { ...base, kind: "area", deductions: [] }
                : { ...base, kind: "length" },
            );
          });
          useEditor.getState().select({ measurementId: id });
          return;
        }
        default:
      }
    },
    [page.id, setDraft],
  );

  /** Finishes a multi-point draft if it has enough points, dropping a doubled last point. */
  const tryFinishMultiPoint = useCallback(() => {
    const current = draftRef.current;
    if (!current || isTwoPoint(current, useEditor.getState().deductionShape)) return;
    const m = matrixRef.current;
    const points = current.points.filter(
      (p, i, all) => i === 0 || distance(apply(m, p), apply(m, all[i - 1])) > 3,
    );
    if (points.length >= minDraftPoints(current.tool)) finishDraft(points);
  }, [finishDraft]);

  // Wheel: zoom around the cursor. On macOS, two-finger scrolling pans and pinching
  // (or Cmd + wheel) zooms, as in other Mac apps. Non-passive to stop page scrolling.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isMac = navigator.platform.toLowerCase().includes("mac");
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const state = useEditor.getState();
      const currentView = state.views[page.id];
      if (!currentView) return;
      const unit = event.deltaMode === 1 ? 16 : 1;
      if (isMac && !event.ctrlKey && !event.metaKey) {
        state.setView(page.id, {
          ...currentView,
          panX: currentView.panX - event.deltaX * unit,
          panY: currentView.panY - event.deltaY * unit,
        });
        return;
      }
      // Mouse wheel notches are large (about 100 px); pinch and touchpad deltas are small.
      const delta = event.deltaY * unit;
      const factor = Math.exp(-delta * (Math.abs(delta) >= 50 ? 0.0015 : 0.01));
      const rect = el.getBoundingClientRect();
      state.setView(
        page.id,
        zoomAt(currentView, factor, { x: event.clientX - rect.left, y: event.clientY - rect.top }),
      );
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [page.id]);

  // Keys that act on the drawing in progress, and Space to pan.
  useEffect(() => {
    const isTyping = (event: KeyboardEvent) =>
      event.target instanceof HTMLElement &&
      event.target.closest("input, textarea, select, [contenteditable]");
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      if (event.code === "Space") {
        spaceRef.current = true;
        event.preventDefault();
        return;
      }
      const current = draftRef.current;
      if (!current) return;
      if (event.key === "Escape") {
        setDraft(null);
      } else if (event.key === "Enter") {
        tryFinishMultiPoint();
      } else if (event.key === "Backspace" || event.key === "Delete") {
        const points = current.points.slice(0, -1);
        setDraft(points.length ? { ...current, points } : null);
      } else {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [setDraft, tryFinishMultiPoint]);

  const startPan = (screen: Point) => {
    const currentView = useEditor.getState().views[page.id];
    if (!currentView) return;
    dragRef.current = { type: "pan", start: screen, view: currentView };
    setPanning(true);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const screen = localPoint(event);
    const state = useEditor.getState();
    // Give keyboard shortcuts back to the plan after using a field of the toolbar or panels.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    containerRef.current?.setPointerCapture(event.pointerId);
    if (event.button === 1 || (event.button === 0 && (state.tool === "hand" || spaceRef.current))) {
      event.preventDefault();
      startPan(screen);
      return;
    }
    if (event.button !== 0) return;
    const target = event.target as Element;
    const shapeId =
      target.closest("[data-measurement-id]")?.getAttribute("data-measurement-id") ?? null;

    if (state.tool === "select") {
      const handle = target.closest("[data-vertex]");
      if (handle) {
        const measurementId = handle.getAttribute("data-handle-for") ?? "";
        const ring = Number(handle.getAttribute("data-ring"));
        const index = Number(handle.getAttribute("data-vertex"));
        state.select({ measurementId, vertex: { ring, index } });
        state.beginGesture();
        dragRef.current = { type: "vertex", measurementId, ring, index };
        return;
      }
      if (shapeId) {
        state.select({ measurementId: shapeId });
        state.beginGesture();
        dragRef.current = {
          type: "move",
          measurementId: shapeId,
          last: apply(invert(matrix), screen),
        };
        return;
      }
      state.select(null);
      startPan(screen);
      return;
    }

    const current = draftRef.current;
    if (state.tool === "deduction" && !current) {
      const selected = state.project.measurements.find(
        (m) => m.id === state.selection?.measurementId,
      );
      const target = selected?.kind === "area" ? selected : undefined;
      if (!target) {
        const clicked = state.project.measurements.find((m) => m.id === shapeId);
        if (clicked?.kind === "area") state.select({ measurementId: clicked.id });
        return;
      }
    }

    const reference = current?.points[current.points.length - 1];
    const point = resolvePoint(screen, event, reference);
    if (!current) {
      const selectedId = state.selection?.measurementId;
      const next: Draft = {
        tool: state.tool,
        points: [point.plan],
        targetId: state.tool === "deduction" ? selectedId : undefined,
      };
      setDraft(next);
      if (isTwoPoint(next, state.deductionShape))
        dragRef.current = { type: "press", downScreen: screen };
      return;
    }
    if (isTwoPoint(current, state.deductionShape)) {
      finishDraft([current.points[0], point.plan]);
      return;
    }
    const first = current.points[0];
    if (
      current.tool !== "length" &&
      current.points.length >= 3 &&
      distance(apply(matrix, first), point.screen) <= CLOSE_RADIUS
    ) {
      finishDraft(current.points);
      return;
    }
    setDraft({ ...current, points: [...current.points, point.plan] });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const screen = localPoint(event);
    const drag = dragRef.current;
    const state = useEditor.getState();
    if (drag?.type === "pan") {
      state.setView(page.id, {
        ...drag.view,
        panX: drag.view.panX + screen.x - drag.start.x,
        panY: drag.view.panY + screen.y - drag.start.y,
      });
      return;
    }
    if (drag?.type === "vertex") {
      const measurement = state.project.measurements.find((m) => m.id === drag.measurementId);
      const ring = measurement ? rings(measurement)[drag.ring + 1] : undefined;
      const previous =
        ring && ring.length > 1 ? ring[(drag.index - 1 + ring.length) % ring.length] : undefined;
      const point = resolvePoint(screen, event, previous, drag);
      setCursor(point);
      state.updateGesture((project) =>
        updateMeasurement(project, drag.measurementId, (m) =>
          moveVertex(m, drag.ring, drag.index, point.plan),
        ),
      );
      return;
    }
    if (drag?.type === "move") {
      const plan = apply(invert(matrix), screen);
      const dx = plan.x - drag.last.x;
      const dy = plan.y - drag.last.y;
      drag.last = plan;
      state.updateGesture((project) =>
        updateMeasurement(project, drag.measurementId, (m) => translateMeasurement(m, dx, dy)),
      );
      return;
    }
    if (state.tool === "select" || state.tool === "hand") {
      setCursor(null);
      return;
    }
    const current = draftRef.current;
    setCursor(resolvePoint(screen, event, current?.points[current.points.length - 1]));
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (!drag) return;
    const state = useEditor.getState();
    if (drag.type === "vertex" || drag.type === "move") {
      state.endGesture();
      return;
    }
    if (drag.type === "press") {
      const screen = localPoint(event);
      const current = draftRef.current;
      if (current && distance(screen, drag.downScreen) > DRAG_THRESHOLD) {
        const point = resolvePoint(screen, event, current.points[0]);
        finishDraft([current.points[0], point.plan]);
      }
    }
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const state = useEditor.getState();
    if (draftRef.current) {
      tryFinishMultiPoint();
      return;
    }
    if (state.tool !== "select" || !state.selection) return;
    const selected = state.project.measurements.find(
      (m) => m.id === state.selection?.measurementId,
    );
    if (!selected) return;
    const screen = localPoint(event);
    let best: { ring: number; index: number; at: Point; d: number } | null = null;
    rings(selected).forEach((ring, r) => {
      const closed = selected.kind === "area";
      const count = closed ? ring.length : ring.length - 1;
      for (let i = 0; i < count; i++) {
        const a = apply(matrix, ring[i]);
        const b = apply(matrix, ring[(i + 1) % ring.length]);
        const hit = closestPointOnSegment(screen, a, b);
        if (hit.distance <= EDGE_RADIUS && (!best || hit.distance < best.d)) {
          best = {
            ring: r - 1,
            index: i + 1,
            at: apply(invert(matrix), hit.point),
            d: hit.distance,
          };
        }
      }
    });
    const edge = best as { ring: number; index: number; at: Point } | null;
    if (!edge) return;
    state.commit((project) =>
      updateMeasurement(project, selected.id, (m) =>
        insertVertex(m, edge.ring, edge.index, edge.at),
      ),
    );
    state.select({ measurementId: selected.id, vertex: { ring: edge.ring, index: edge.index } });
  };

  const onContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    tryFinishMultiPoint();
  };

  const selected = visibleMeasurements.find((m) => m.id === selection?.measurementId) ?? null;
  const cursorClass = panning
    ? "is-panning"
    : tool === "hand"
      ? "is-hand"
      : tool === "select"
        ? "is-select"
        : "is-drawing";

  return (
    <div className="editor">
      <div className="editor-hint">
        <div className="editor-hint-text">{HINTS[tool]}</div>
        {!page.scale && (
          <div className="scale-banner" role="alert">
            Échelle non définie pour cette page : les mesures ne sont pas chiffrées.
            <button
              type="button"
              onClick={() => useEditor.getState().set({ scaleDialogOpen: true })}
            >
              Définir l'échelle
            </button>
          </div>
        )}
      </div>
      <div
        ref={containerRef}
        role="application"
        aria-label="Plan"
        className={`editor-canvas ${cursorClass}`}
        data-testid="editor"
        data-matrix={matrix.join(",")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        <PlanLayer page={page} matrix={matrix} width={size.width} height={size.height} />
        <ShapesLayer
          measurements={visibleMeasurements}
          groups={groups}
          matrix={matrix}
          zoom={view.zoom}
          selectedId={selection?.measurementId ?? null}
        />
        {showLabels && (
          <LabelsLayer
            measurements={visibleMeasurements}
            groups={groups}
            page={page}
            matrix={matrix}
            display={display}
          />
        )}
        <OverlayLayer
          page={page}
          matrix={matrix}
          selected={tool === "select" || tool === "deduction" ? selected : null}
          selectedVertex={selection?.vertex}
          draft={draft}
          cursor={cursor}
          deductionShape={deductionShape}
          planSegments={planSegments}
        />
      </div>
    </div>
  );
}

interface OverlayProps {
  page: Page;
  matrix: Matrix;
  selected: Measurement | null;
  selectedVertex?: { ring: number; index: number };
  draft: Draft | null;
  cursor: Cursor | null;
  deductionShape: "polygon" | "rectangle";
  planSegments: SegmentSet | null;
}

/** Snap marker by target: square for an end or vertex, cross for a crossing, diamond on a line. */
function SnapMarker({ cursor }: { cursor: Cursor }) {
  const { x, y } = cursor.screen;
  const plan = cursor.snapKind !== "vertex";
  const className = `snap-marker ${plan ? "is-plan" : ""}`;
  if (cursor.snapKind === "intersection") {
    return (
      <path
        className={className}
        d={`M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x - 6} ${y + 6}L${x + 6} ${y - 6}`}
      />
    );
  }
  if (cursor.snapKind === "on") {
    return (
      <path className={className} d={`M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}Z`} />
    );
  }
  return <rect className={className} x={x - 7} y={y - 7} width={14} height={14} />;
}

/** Screen-space feedback: vertex handles, drawing preview, snap marker and live values. */
function OverlayLayer({
  page,
  matrix,
  selected,
  selectedVertex,
  draft,
  cursor,
  deductionShape,
  planSegments,
}: OverlayProps) {
  const display = useEditor((s) => s.project.display);
  const toScreen = (p: Point) => apply(matrix, p);

  let preview: React.ReactNode = null;
  let live: string | null = null;
  if (draft) {
    const k = page.scale?.metersPerUnit ?? null;
    const pending = cursor ? [...draft.points, cursor.plan] : draft.points;
    const twoPoint = isTwoPoint(draft, deductionShape);
    const isRect =
      draft.tool === "rectangle" || (draft.tool === "deduction" && deductionShape === "rectangle");
    const shape =
      isRect && pending.length >= 2 ? rectangleCorners(pending[0], pending[1], matrix) : pending;
    const closed =
      draft.tool === "area" || draft.tool === "deduction" || draft.tool === "rectangle";
    const pts = shape.map(toScreen);
    const path =
      pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join("") +
      (closed && pts.length > 2 ? "Z" : "");
    preview = (
      <>
        <path
          d={path}
          className={`draft-shape ${draft.tool === "calibrate" ? "is-calibration" : ""}`}
        />
        {draft.points.map((p, i) => {
          const s = toScreen(p);
          return (
            <circle
              // biome-ignore lint/suspicious/noArrayIndexKey: draft points are positional
              key={i}
              cx={s.x}
              cy={s.y}
              r={i === 0 && !twoPoint ? 5 : 3.5}
              className="draft-point"
            />
          );
        })}
      </>
    );
    if (draft.tool === "calibrate") {
      live = "Cote de référence";
    } else if (k != null && closed) {
      live = shape.length >= 3 ? formatArea(shoelaceArea(shape) * k * k, display) : null;
    } else if (k != null) {
      const total = polylineLength(pending) * k;
      const last =
        pending.length >= 2
          ? distance(pending[pending.length - 2], pending[pending.length - 1]) * k
          : 0;
      live =
        pending.length > 2
          ? `${formatLength(last, display)} · total ${formatLength(total, display)}`
          : formatLength(total, display);
    }
  }

  return (
    <svg className="overlay-layer" aria-hidden="true">
      {selected &&
        rings(selected).map((ring, r) =>
          ring.map((p, i) => {
            const s = toScreen(p);
            const active = selectedVertex?.ring === r - 1 && selectedVertex.index === i;
            return (
              <rect
                // biome-ignore lint/suspicious/noArrayIndexKey: vertices are positional
                key={`${r}-${i}`}
                className={`vertex-handle ${active ? "is-active" : ""}`}
                data-handle-for={selected.id}
                data-ring={r - 1}
                data-vertex={i}
                x={s.x - 5}
                y={s.y - 5}
                width={10}
                height={10}
              />
            );
          }),
        )}
      {preview}
      {cursor?.snapped &&
        planSegments &&
        cursor.segments?.map((i) => {
          const s = planSegments.coords;
          const a = toScreen({ x: s[4 * i], y: s[4 * i + 1] });
          const b = toScreen({ x: s[4 * i + 2], y: s[4 * i + 3] });
          return <line key={i} className="snap-segment" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
      {cursor?.snapped && <SnapMarker cursor={cursor} />}
      {cursor && live && (
        <foreignObject x={cursor.screen.x + 14} y={cursor.screen.y + 14} width={260} height={32}>
          <div className="live-value">{live}</div>
        </foreignObject>
      )}
    </svg>
  );
}
