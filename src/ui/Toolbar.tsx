import {
  FilePlus,
  FileSpreadsheet,
  FolderOpen,
  Hand,
  ImagePlus,
  Maximize,
  MousePointer2,
  Pentagon,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scaling,
  Scissors,
  Spline,
  Square,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ReactNode } from "react";
import { addGroup, createGroup } from "../core/ops";
import { addPlans, exportCsv, newProject, openProject, saveProject } from "../state/actions";
import { fitPage, rotateCurrentPage, zoomActualSize, zoomBy } from "../state/commands";
import { TOOL_KIND, type ToolId, useEditor } from "../state/store";

interface ToolDef {
  id: ToolId;
  label: string;
  key: string;
  icon: ReactNode;
}

export const TOOLS: ToolDef[] = [
  { id: "select", label: "Sélection", key: "V", icon: <MousePointer2 size={18} /> },
  { id: "hand", label: "Main", key: "H", icon: <Hand size={18} /> },
  { id: "distance", label: "Distance", key: "D", icon: <Ruler size={18} /> },
  { id: "length", label: "Longueur", key: "L", icon: <Spline size={18} /> },
  { id: "area", label: "Surface", key: "A", icon: <Pentagon size={18} /> },
  { id: "rectangle", label: "Rectangle", key: "R", icon: <Square size={18} /> },
  { id: "deduction", label: "Déduction", key: "S", icon: <Scissors size={18} /> },
  { id: "calibrate", label: "Échelle", key: "K", icon: <Scaling size={18} /> },
];

const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl+";

function Button({
  title,
  onClick,
  children,
  disabled,
  active,
  testId,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  active?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className={`tool-button ${active ? "is-active" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

function GroupPicker() {
  const tool = useEditor((s) => s.tool);
  const groups = useEditor((s) => s.project.groups);
  const activeGroup = useEditor((s) => s.activeGroup);
  const kind = TOOL_KIND[tool];
  if (!kind) return null;
  const options = groups.filter((g) => g.kind === kind);
  const active = options.find((g) => g.id === activeGroup[kind]) ?? options[0];
  return (
    <label className="toolbar-field">
      Groupe
      <select
        data-testid="group-picker"
        value={active?.id ?? ""}
        onChange={(e) => {
          const state = useEditor.getState();
          if (e.target.value === "__new") {
            const group = createGroup(state.project, kind);
            state.commit((p) => addGroup(p, group));
            state.setActiveGroup(kind, group.id);
          } else {
            state.setActiveGroup(kind, e.target.value);
          }
        }}
      >
        {!active && <option value="">(nouveau groupe)</option>}
        {options.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
        <option value="__new">+ Nouveau groupe</option>
      </select>
    </label>
  );
}

function DeductionShapePicker() {
  const tool = useEditor((s) => s.tool);
  const shape = useEditor((s) => s.deductionShape);
  if (tool !== "deduction") return null;
  return (
    <label className="toolbar-field">
      Forme
      <select
        value={shape}
        onChange={(e) =>
          useEditor.getState().set({ deductionShape: e.target.value as "polygon" | "rectangle" })
        }
      >
        <option value="polygon">Polygone</option>
        <option value="rectangle">Rectangle</option>
      </select>
    </label>
  );
}

export function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const hasPage = useEditor((s) => s.currentPageId != null);
  const hasPlans = useEditor((s) => s.project.documents.length > 0);
  const setTool = useEditor((s) => s.setTool);

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <Button title={`Nouveau projet`} onClick={newProject}>
          <FilePlus size={18} />
        </Button>
        <Button title={`Ouvrir un projet (${mod}O)`} onClick={openProject} testId="open-project">
          <FolderOpen size={18} />
        </Button>
        <Button
          title={`Enregistrer (${mod}S)`}
          onClick={() => saveProject()}
          disabled={!hasPlans}
          testId="save-project"
        >
          <Save size={18} />
        </Button>
        <Button title="Ajouter un plan (PDF ou image)" onClick={addPlans} testId="add-plan">
          <ImagePlus size={18} />
        </Button>
        <Button
          title="Exporter le métré (CSV pour Excel)"
          onClick={exportCsv}
          disabled={!hasPlans}
          testId="export-csv"
        >
          <FileSpreadsheet size={18} />
        </Button>
      </div>
      <div className="toolbar-group">
        <Button
          title={`Annuler (${mod}Z)`}
          onClick={() => useEditor.getState().undo()}
          disabled={!canUndo}
          testId="undo"
        >
          <Undo2 size={18} />
        </Button>
        <Button
          title={`Rétablir (${mod}Y)`}
          onClick={() => useEditor.getState().redo()}
          disabled={!canRedo}
          testId="redo"
        >
          <Redo2 size={18} />
        </Button>
      </div>
      <div className="toolbar-group" role="toolbar" aria-label="Outils">
        {TOOLS.map((t) => (
          <Button
            key={t.id}
            title={`${t.label} (${t.key})`}
            onClick={() => setTool(t.id)}
            active={tool === t.id}
            disabled={!hasPage}
            testId={`tool-${t.id}`}
          >
            {t.icon}
          </Button>
        ))}
      </div>
      <div className="toolbar-group">
        <Button title="Zoom arrière (-)" onClick={() => zoomBy(1 / 1.25)} disabled={!hasPage}>
          <ZoomOut size={18} />
        </Button>
        <Button title="Zoom avant (+)" onClick={() => zoomBy(1.25)} disabled={!hasPage}>
          <ZoomIn size={18} />
        </Button>
        <Button
          title={`Ajuster à la fenêtre (${mod}0)`}
          onClick={fitPage}
          disabled={!hasPage}
          testId="fit"
        >
          <Maximize size={18} />
        </Button>
        <Button
          title={`Taille réelle, 100 % (${mod}1)`}
          onClick={zoomActualSize}
          disabled={!hasPage}
        >
          <span className="text-icon">1:1</span>
        </Button>
        <Button title="Pivoter à gauche" onClick={() => rotateCurrentPage(-1)} disabled={!hasPage}>
          <RotateCcw size={18} />
        </Button>
        <Button
          title="Pivoter à droite"
          onClick={() => rotateCurrentPage(1)}
          disabled={!hasPage}
          testId="rotate-right"
        >
          <RotateCw size={18} />
        </Button>
      </div>
      <div className="toolbar-group toolbar-options">
        <GroupPicker />
        <DeductionShapePicker />
      </div>
    </header>
  );
}
