import { useEffect } from "react";
import { Editor } from "./editor/Editor";
import { platform } from "./platform";
import { handleDroppedFiles, newProject, openProject, saveProject } from "./state/actions";
import { deleteSelection, fitPage, zoomActualSize, zoomBy } from "./state/commands";
import { isDirty, type ToolId, useEditor } from "./state/store";
import { PagesPanel } from "./ui/PagesPanel";
import { CalibrationDialog, ScaleDialog } from "./ui/ScaleDialogs";
import { SidePanel } from "./ui/SidePanel";
import { StatusBar } from "./ui/StatusBar";
import { Toolbar } from "./ui/Toolbar";

const TOOL_KEYS: Record<string, ToolId> = {
  v: "select",
  h: "hand",
  d: "distance",
  l: "length",
  a: "area",
  r: "rectangle",
  s: "deduction",
  k: "calibrate",
};

function isTyping(event: KeyboardEvent): boolean {
  return (
    event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, select, [contenteditable]") != null
  );
}

function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useEditor.getState();
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command) {
        const handlers: Record<string, () => void> = {
          z: () => (event.shiftKey ? state.redo() : state.undo()),
          y: () => state.redo(),
          s: () => void saveProject(event.shiftKey),
          o: () => void openProject(),
          n: () => void newProject(),
          "0": fitPage,
          "1": zoomActualSize,
        };
        const handler = handlers[key];
        if (handler && !(isTyping(event) && (key === "z" || key === "y"))) {
          event.preventDefault();
          handler();
        }
        return;
      }
      if (isTyping(event) || event.altKey || state.scaleDialogOpen || state.pendingCalibration)
        return;
      const hasPage = state.currentPageId != null;
      if (TOOL_KEYS[key] && hasPage) {
        state.setTool(TOOL_KEYS[key]);
      } else if (key === "m") {
        state.toggle("showLabels");
      } else if (event.key === "F8") {
        state.toggle("ortho");
      } else if (event.key === "F9") {
        state.toggle("snapPlan");
      } else if (event.key === "Delete" || event.key === "Backspace") {
        deleteSelection();
      } else if (event.key === "Escape") {
        if (state.selection) state.select(null);
        else state.setTool("select");
      } else if (event.key === "+" || event.key === "=") {
        zoomBy(1.25);
      } else if (event.key === "-") {
        zoomBy(1 / 1.25);
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

/** Window title, close guard and file drop. */
function useWindowIntegration() {
  const name = useEditor((s) => s.project.name);
  const dirty = useEditor(isDirty);
  useEffect(() => {
    platform.setTitle(`${name}${dirty ? " •" : ""} — Quoter Plan B`);
  }, [name, dirty]);
  useEffect(() => platform.onCloseRequested(() => isDirty(useEditor.getState())), []);
  useEffect(() => platform.onFilesDropped((files) => void handleDroppedFiles(files)), []);
}

function BusyOverlay() {
  const busy = useEditor((s) => s.busy);
  if (!busy) return null;
  return (
    <div className="busy-overlay" role="status">
      <div className="busy-card">{busy}</div>
    </div>
  );
}

export function App() {
  useShortcuts();
  useWindowIntegration();
  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <PagesPanel />
        <Editor />
        <SidePanel />
      </div>
      <StatusBar />
      <ScaleDialog />
      <CalibrationDialog />
      <BusyOverlay />
    </div>
  );
}
