import { polygonLabelPoint, polylineMidpoint } from "../core/geometry";
import type { Page } from "../core/model";
import { removeMeasurement, removeVertex, rotatePage, updateMeasurement } from "../core/ops";
import { centerOn, clampZoom, fitView, zoomAt } from "../editor/view";
import { currentPage, useEditor } from "./store";

/** View and selection commands shared by the toolbar, panels and shortcuts. */

/** Screen pixels per plan unit at 100 %: PDF points shown at their paper size (96 dpi). */
export function unitZoom(page: Page): number {
  const doc = useEditor.getState().project.documents.find((d) => d.id === page.documentId);
  return doc?.kind === "pdf" ? 96 / 72 : 1;
}

function viewportCenter() {
  const { width, height } = useEditor.getState().viewport;
  return { x: width / 2, y: height / 2 };
}

export function zoomBy(factor: number): void {
  const state = useEditor.getState();
  const page = currentPage(state);
  const view = page && state.views[page.id];
  if (page && view) state.setView(page.id, zoomAt(view, factor, viewportCenter()));
}

export function fitPage(): void {
  const state = useEditor.getState();
  const page = currentPage(state);
  if (page && state.viewport.width)
    state.setView(page.id, fitView(page, state.viewport.width, state.viewport.height));
}

export function zoomActualSize(): void {
  const state = useEditor.getState();
  const page = currentPage(state);
  const view = page && state.views[page.id];
  if (page && view)
    state.setView(page.id, zoomAt(view, clampZoom(unitZoom(page)) / view.zoom, viewportCenter()));
}

export function rotateCurrentPage(quarterTurns: 1 | -1): void {
  const state = useEditor.getState();
  const page = currentPage(state);
  if (!page) return;
  state.commit((project) => rotatePage(project, page.id, quarterTurns));
  const rotated = currentPage(useEditor.getState());
  if (rotated && state.viewport.width) {
    state.setView(page.id, fitView(rotated, state.viewport.width, state.viewport.height));
  }
}

/** Deletes the selected vertex, or the selected measurement. */
export function deleteSelection(): void {
  const state = useEditor.getState();
  const selection = state.selection;
  if (!selection) return;
  const { measurementId, vertex } = selection;
  if (vertex) {
    state.commit((project) =>
      updateMeasurement(project, measurementId, (m) => removeVertex(m, vertex.ring, vertex.index)),
    );
    state.select({ measurementId });
    return;
  }
  state.commit((project) => removeMeasurement(project, measurementId));
  state.select(null);
}

/** Shows a measurement: switches page if needed, selects it and centres the view on it. */
export function goToMeasurement(measurementId: string): void {
  const state = useEditor.getState();
  const measurement = state.project.measurements.find((m) => m.id === measurementId);
  const page = measurement && state.project.pages.find((p) => p.id === measurement.pageId);
  if (!measurement || !page) return;
  if (state.currentPageId !== page.id) state.setPage(page.id);
  state.select({ measurementId });
  const { width, height } = state.viewport;
  if (!width) return;
  const view = useEditor.getState().views[page.id] ?? fitView(page, width, height);
  const target =
    measurement.kind === "area"
      ? polygonLabelPoint(measurement.points)
      : polylineMidpoint(measurement.points);
  state.setView(page.id, centerOn(view, page, target, viewportCenter()));
}
