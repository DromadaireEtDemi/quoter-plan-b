import { ChevronDown, ChevronRight, CircleAlert, Eye, EyeOff, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { measurementValues } from "../core/measure";
import type { Group, MeasureKind } from "../core/model";
import {
  addGroup,
  createGroup,
  moveToGroup,
  removeDeduction,
  removeGroup,
  updateGroup,
  updateMeasurement,
} from "../core/ops";
import { buildReport, measurementTitle } from "../core/report";
import { formatArea, formatLength } from "../core/units";
import { platform } from "../platform";
import { deleteSelection, goToMeasurement } from "../state/commands";
import { useEditor } from "../state/store";

export function SidePanel() {
  return (
    <aside className="panel side-panel">
      <SelectionSection />
      <GroupsSection />
    </aside>
  );
}

function SelectionSection() {
  const selection = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const measurement = project.measurements.find((m) => m.id === selection?.measurementId);
  if (!measurement) return null;
  const page = project.pages.find((p) => p.id === measurement.pageId);
  const values = measurementValues(measurement, page);
  const d = project.display;
  const groups = project.groups.filter((g) => g.kind === measurement.kind);
  const commit = useEditor.getState().commit;

  return (
    <section className="panel-section" data-testid="selection">
      <div className="panel-header">
        <h2>{measurement.kind === "area" ? "Surface" : "Longueur"}</h2>
        <button
          type="button"
          className="icon-button"
          title="Supprimer la mesure (Suppr)"
          onClick={() => {
            useEditor.getState().select({ measurementId: measurement.id });
            deleteSelection();
          }}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <label className="field">
        Étiquette
        <input
          key={`${measurement.id}-${measurement.label}`}
          data-testid="measurement-label"
          defaultValue={measurement.label}
          placeholder="ex. Chambre 1"
          onBlur={(e) => {
            const label = e.target.value;
            if (label !== measurement.label) {
              commit((p) => updateMeasurement(p, measurement.id, (m) => ({ ...m, label })));
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      <label className="field">
        Groupe
        <select
          value={measurement.groupId}
          onChange={(e) => commit((p) => moveToGroup(p, measurement.id, e.target.value))}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <dl className="values" data-testid="measurement-values">
        {values.kind === "length" ? (
          <>
            <dt>Longueur</dt>
            <dd data-testid="value-length">{formatLength(values.length, d)}</dd>
            <dt>Segments</dt>
            <dd>{measurement.points.length - 1}</dd>
          </>
        ) : (
          <>
            <dt>Surface nette</dt>
            <dd data-testid="value-net">{formatArea(values.netArea, d)}</dd>
            {measurement.kind === "area" && measurement.deductions.length > 0 && (
              <>
                <dt>Surface brute</dt>
                <dd data-testid="value-gross">{formatArea(values.grossArea, d)}</dd>
                <dt>Déductions</dt>
                <dd data-testid="value-deducted">{formatArea(values.deductedArea, d)}</dd>
              </>
            )}
            <dt>Périmètre</dt>
            <dd data-testid="value-perimeter">{formatLength(values.perimeter, d)}</dd>
          </>
        )}
      </dl>
      {measurement.kind === "area" && measurement.deductions.length > 0 && (
        <ul className="deduction-list">
          {measurement.deductions.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: deductions are positional
            <li key={i}>
              Déduction {i + 1}
              <button
                type="button"
                className="icon-button"
                title="Retirer cette déduction"
                onClick={() =>
                  commit((p) => updateMeasurement(p, measurement.id, (m) => removeDeduction(m, i)))
                }
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!page?.scale && <p className="hint-warning">Page sans échelle : valeurs non calculées.</p>}
    </section>
  );
}

function GroupsSection() {
  const project = useEditor((s) => s.project);
  const activeGroup = useEditor((s) => s.activeGroup);
  const selectedId = useEditor((s) => s.selection?.measurementId);
  const report = useMemo(() => buildReport(project), [project]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const d = project.display;

  const add = (kind: MeasureKind) => {
    const state = useEditor.getState();
    const group = createGroup(state.project, kind);
    state.commit((p) => addGroup(p, group));
    state.setActiveGroup(kind, group.id);
  };

  const remove = async (group: Group, count: number) => {
    const ok = await platform.confirm(
      count
        ? `Supprimer le groupe « ${group.name} » et ses ${count} mesure(s) ?`
        : `Supprimer le groupe « ${group.name} » ?`,
    );
    if (ok) useEditor.getState().commit((p) => removeGroup(p, group.id));
  };

  const toggleCollapsed = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  return (
    <section className="panel-section groups-section">
      <div className="panel-header">
        <h2>Métré</h2>
        <div className="header-actions">
          <button
            type="button"
            className="text-button"
            onClick={() => add("area")}
            title="Nouveau groupe de surfaces"
          >
            <Plus size={14} /> Surface
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => add("length")}
            title="Nouveau groupe de longueurs"
          >
            <Plus size={14} /> Longueur
          </button>
        </div>
      </div>
      {report.length === 0 && (
        <p className="panel-empty">Les mesures tracées s'affichent ici, par groupe.</p>
      )}
      <ul className="group-list" data-testid="group-list">
        {report.map((g) => {
          const { group } = g;
          const isOpen = !collapsed.has(group.id);
          const isActive = activeGroup[group.kind] === group.id;
          const total = group.kind === "area" ? formatArea(g.total, d) : formatLength(g.total, d);
          return (
            <li
              key={group.id}
              className={`group ${isActive ? "is-active" : ""}`}
              data-group={group.name}
            >
              <div className="group-row">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => toggleCollapsed(group.id)}
                  title={isOpen ? "Replier" : "Déplier"}
                >
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <input
                  type="color"
                  className="color-swatch"
                  value={group.color}
                  title="Couleur du groupe"
                  onChange={(e) =>
                    useEditor
                      .getState()
                      .commit((p) => updateGroup(p, group.id, { color: e.target.value }))
                  }
                />
                <input
                  className="group-name"
                  key={`${group.id}-${group.name}`}
                  defaultValue={group.name}
                  title="Nom du groupe"
                  onFocus={() => useEditor.getState().setActiveGroup(group.kind, group.id)}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== group.name)
                      useEditor.getState().commit((p) => updateGroup(p, group.id, { name }));
                    else e.target.value = group.name;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                <span className="group-total" data-testid="group-total">
                  {total}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  title={group.visible ? "Masquer" : "Afficher"}
                  onClick={() =>
                    useEditor
                      .getState()
                      .commit((p) => updateGroup(p, group.id, { visible: !group.visible }))
                  }
                >
                  {group.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Supprimer le groupe"
                  onClick={() => remove(group, g.count)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              {g.unscaledCount > 0 && (
                <p className="hint-warning">
                  <CircleAlert size={12} /> {g.unscaledCount} mesure(s) sur une page sans échelle,
                  hors total.
                </p>
              )}
              {isOpen &&
                g.pages.map((section) => (
                  <div key={section.page.id} className="group-page">
                    <div className="group-page-title">
                      <span>{section.page.name}</span>
                      <span>
                        {section.total == null
                          ? "—"
                          : group.kind === "area"
                            ? formatArea(section.total, d)
                            : formatLength(section.total, d)}
                      </span>
                    </div>
                    <ul>
                      {section.lines.map((line) => {
                        const v = line.values;
                        return (
                          <li key={line.measurement.id}>
                            <button
                              type="button"
                              className={`measure-row ${line.measurement.id === selectedId ? "is-selected" : ""}`}
                              onClick={() => goToMeasurement(line.measurement.id)}
                            >
                              <span>{measurementTitle(line)}</span>
                              <span>
                                {v.kind === "length"
                                  ? formatLength(v.length, d)
                                  : formatArea(v.netArea, d)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
