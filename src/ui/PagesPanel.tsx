import { CircleAlert, ImagePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { removePage, updatePage } from "../core/ops";
import { platform } from "../platform";
import { addPlans } from "../state/actions";
import { useEditor } from "../state/store";

export function PagesPanel() {
  const pages = useEditor((s) => s.project.pages);
  const measurements = useEditor((s) => s.project.measurements);
  const currentPageId = useEditor((s) => s.currentPageId);
  const [editing, setEditing] = useState<string | null>(null);

  const rename = (id: string, name: string) => {
    const trimmed = name.trim();
    if (trimmed) useEditor.getState().commit((p) => updatePage(p, id, { name: trimmed }));
    setEditing(null);
  };

  const remove = async (id: string, name: string) => {
    const count = measurements.filter((m) => m.pageId === id).length;
    const ok = await platform.confirm(
      count
        ? `Retirer la page « ${name} » et ses ${count} mesure(s) du projet ?`
        : `Retirer la page « ${name} » du projet ?`,
    );
    if (ok) useEditor.getState().commit((p) => removePage(p, id));
  };

  return (
    <aside className="panel pages-panel">
      <div className="panel-header">
        <h2>Pages</h2>
        <button type="button" className="icon-button" title="Ajouter un plan" onClick={addPlans}>
          <ImagePlus size={16} />
        </button>
      </div>
      <ul className="page-list" data-testid="page-list">
        {pages.map((page) => {
          const count = measurements.filter((m) => m.pageId === page.id).length;
          return (
            <li key={page.id} className={page.id === currentPageId ? "is-current" : ""}>
              {editing === page.id ? (
                <input
                  // biome-ignore lint/a11y/noAutofocus: the field appears on an explicit rename request
                  autoFocus
                  defaultValue={page.name}
                  onBlur={(e) => rename(page.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") rename(page.id, e.currentTarget.value);
                    if (e.key === "Escape") setEditing(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="page-item"
                  onClick={() => useEditor.getState().setPage(page.id)}
                  onDoubleClick={() => setEditing(page.id)}
                  title="Double-clic pour renommer"
                >
                  <span className="page-name">{page.name}</span>
                  <span className="page-meta">
                    {!page.scale && (
                      <span className="badge badge-warning" title="Échelle non définie">
                        <CircleAlert size={12} /> échelle
                      </span>
                    )}
                    {count > 0 && <span className="badge">{count}</span>}
                  </span>
                </button>
              )}
              <button
                type="button"
                className="icon-button page-remove"
                title="Retirer la page"
                onClick={() => remove(page.id, page.name)}
              >
                <Trash2 size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      {pages.length === 0 && <p className="panel-empty">Aucune page.</p>}
    </aside>
  );
}
