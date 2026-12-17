import type { Page, PlanDocument } from "../core/model";
import { formatRatio, pdfRatioFromScale } from "../core/scale";
import { formatNumber, LENGTH_UNITS, type LengthUnit } from "../core/units";
import { unitZoom } from "../state/commands";
import { currentPage, type ToggleFlag, useEditor } from "../state/store";

/** Short description of a page scale for the status bar. */
export function describeScale(page: Page, doc: PlanDocument | undefined): string {
  if (!page.scale) return "non définie";
  if (doc?.kind === "pdf") return formatRatio(pdfRatioFromScale(page.scale.metersPerUnit));
  return `1 px = ${formatNumber(page.scale.metersPerUnit * 1000, 2)} mm`;
}

function Toggle({ flag, label, title }: { flag: ToggleFlag; label: string; title: string }) {
  const on = useEditor((s) => s[flag]);
  return (
    <button
      type="button"
      className={`status-toggle ${on ? "is-on" : ""}`}
      aria-pressed={on}
      title={title}
      onClick={() => useEditor.getState().toggle(flag)}
      data-testid={`toggle-${flag}`}
    >
      {label}
    </button>
  );
}

export function StatusBar() {
  const page = useEditor(currentPage);
  const doc = useEditor((s) => s.project.documents.find((d) => d.id === page?.documentId));
  const view = useEditor((s) => (page ? s.views[page.id] : undefined));
  const display = useEditor((s) => s.project.display);
  const commit = useEditor((s) => s.commit);

  return (
    <footer className="status-bar">
      {page && (
        <button
          type="button"
          className={`status-scale ${page.scale ? "" : "is-missing"}`}
          onClick={() => useEditor.getState().set({ scaleDialogOpen: true })}
          title="Définir l'échelle de la page"
          data-testid="scale-status"
        >
          Échelle : {describeScale(page, doc)}
        </button>
      )}
      <Toggle
        flag="ortho"
        label="Ortho"
        title="Contraindre à 0°, 45° et 90° (F8 ; Maj maintenu inverse)"
      />
      <Toggle
        flag="snap"
        label="Accrochage"
        title="Accrocher aux sommets existants (Alt maintenu pour l'ignorer)"
      />
      <Toggle
        flag="snapPlan"
        label="Plan"
        title="Accrocher aux traits du plan PDF : coins, intersections, traits (F9 ; Alt maintenu pour l'ignorer)"
      />
      <Toggle flag="showLabels" label="Bulles" title="Afficher les valeurs sur le plan (M)" />
      <span className="status-spacer" />
      <label className="status-field">
        Unité
        <select
          value={display.lengthUnit}
          data-testid="unit-select"
          onChange={(e) =>
            commit((p) => ({
              ...p,
              display: { ...p.display, lengthUnit: e.target.value as LengthUnit },
            }))
          }
        >
          {LENGTH_UNITS.map((u) => (
            <option key={u} value={u}>
              {u} / {u}²
            </option>
          ))}
        </select>
      </label>
      <label className="status-field">
        Décimales
        <select
          value={display.decimals}
          onChange={(e) =>
            commit((p) => ({ ...p, display: { ...p.display, decimals: Number(e.target.value) } }))
          }
        >
          {[0, 1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {page && view && (
        <span className="status-zoom" data-testid="status-zoom">
          {Math.round((view.zoom / unitZoom(page)) * 100)} %
        </span>
      )}
    </footer>
  );
}
