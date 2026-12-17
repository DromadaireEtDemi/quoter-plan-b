import { useState } from "react";
import { distance } from "../core/geometry";
import { copyScale, setPageScale } from "../core/ops";
import { COMMON_RATIOS, scaleFromCalibration, scaleFromPdfRatio } from "../core/scale";
import { LENGTH_UNITS, type LengthUnit, parseDecimal, toMeters } from "../core/units";
import { currentPage, useEditor } from "../state/store";
import { Dialog } from "./Dialog";
import { describeScale } from "./StatusBar";

/** Scale of the current page: by known dimension, by drawing ratio, or copied to other pages. */
export function ScaleDialog() {
  const open = useEditor((s) => s.scaleDialogOpen);
  const page = useEditor(currentPage);
  const pages = useEditor((s) => s.project.pages);
  const doc = useEditor((s) => s.project.documents.find((d) => d.id === page?.documentId));
  const [ratioText, setRatioText] = useState("100");
  const [targets, setTargets] = useState<Set<string>>(new Set());
  if (!open || !page) return null;

  const close = () => {
    useEditor.getState().set({ scaleDialogOpen: false });
    setTargets(new Set());
  };
  const ratio = parseDecimal(ratioText);
  const others = pages.filter((p) => p.id !== page.id);

  return (
    <Dialog title={`Échelle — ${page.name}`} onClose={close} testId="scale-dialog">
      <p className="dialog-current">
        Échelle actuelle : <strong>{describeScale(page, doc)}</strong>
      </p>

      <section className="dialog-section">
        <h3>Par une cote connue</h3>
        <p>
          Cliquez les deux extrémités d'une dimension connue du plan, puis saisissez sa longueur
          réelle. Choisissez la cote la plus longue possible.
        </p>
        <button
          type="button"
          className="primary"
          data-testid="start-calibration"
          onClick={() => {
            close();
            useEditor.getState().setTool("calibrate");
          }}
        >
          Tracer la cote (K)
        </button>
      </section>

      <section className="dialog-section">
        <h3>Par l'échelle du plan</h3>
        {doc?.kind === "pdf" ? (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (ratio == null || ratio <= 0) return;
              const metersPerUnit = scaleFromPdfRatio(ratio);
              useEditor
                .getState()
                .commit((p) =>
                  setPageScale(p, page.id, { metersPerUnit, source: { kind: "ratio", ratio } }),
                );
            }}
          >
            <span>1 :</span>
            <input
              list="common-ratios"
              value={ratioText}
              onChange={(e) => setRatioText(e.target.value)}
              data-testid="ratio-input"
              inputMode="decimal"
            />
            <datalist id="common-ratios">
              {COMMON_RATIOS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
            <button type="submit" disabled={ratio == null || ratio <= 0} data-testid="apply-ratio">
              Appliquer
            </button>
          </form>
        ) : (
          <p className="hint">
            Une image n'a pas de taille papier connue : utilisez une cote connue.
          </p>
        )}
        <p className="hint">
          Vérifiez ensuite une cote avec l'outil Distance : un PDF réduit ou agrandi à l'impression
          fausse l'échelle annoncée.
        </p>
      </section>

      {others.length > 0 && (
        <section className="dialog-section">
          <h3>Appliquer à d'autres pages</h3>
          <ul className="check-list">
            {others.map((p) => (
              <li key={p.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={targets.has(p.id)}
                    onChange={(e) => {
                      const next = new Set(targets);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      setTargets(next);
                    }}
                  />
                  {p.name}{" "}
                  <span className="hint">({p.scale ? "déjà définie" : "sans échelle"})</span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={!page.scale || targets.size === 0}
            onClick={() => {
              useEditor.getState().commit((p) => copyScale(p, page.id, [...targets]));
              setTargets(new Set());
            }}
          >
            Copier l'échelle sur {targets.size} page(s)
          </button>
        </section>
      )}

      <div className="dialog-actions">
        {page.scale && (
          <button
            type="button"
            onClick={() => useEditor.getState().commit((p) => setPageScale(p, page.id, null))}
          >
            Effacer l'échelle
          </button>
        )}
        <button type="button" className="primary" onClick={close} data-testid="close-scale">
          Fermer
        </button>
      </div>
    </Dialog>
  );
}

/** Asks the real length of the reference dimension just drawn. */
export function CalibrationDialog() {
  const pending = useEditor((s) => s.pendingCalibration);
  const page = useEditor(currentPage);
  const displayUnit = useEditor((s) => s.project.display.lengthUnit);
  const [text, setText] = useState("");
  const [unit, setUnit] = useState<LengthUnit | null>(null);
  if (!pending || !page) return null;

  const chosenUnit = unit ?? displayUnit;
  const value = parseDecimal(text);
  const cancel = () => {
    useEditor.getState().set({ pendingCalibration: null });
    setText("");
  };
  const apply = () => {
    if (value == null || value <= 0) return;
    const realLength = value;
    const metersPerUnit = scaleFromCalibration(
      pending.p1,
      pending.p2,
      toMeters(realLength, chosenUnit),
    );
    const state = useEditor.getState();
    state.commit((p) =>
      setPageScale(p, page.id, {
        metersPerUnit,
        source: {
          kind: "calibration",
          p1: pending.p1,
          p2: pending.p2,
          realLength,
          unit: chosenUnit,
        },
      }),
    );
    state.set({ pendingCalibration: null });
    state.setTool("select");
    setText("");
  };

  return (
    <Dialog title="Longueur réelle de la cote" onClose={cancel} testId="calibration-dialog">
      <p>
        Cote tracée : {Math.round(distance(pending.p1, pending.p2))} unités du plan. Saisissez sa
        longueur réelle.
      </p>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="ex. 4,50"
          inputMode="decimal"
          data-testid="calibration-length"
        />
        <select
          value={chosenUnit}
          onChange={(e) => setUnit(e.target.value as LengthUnit)}
          data-testid="calibration-unit"
        >
          {LENGTH_UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="primary"
          disabled={value == null || value <= 0}
          data-testid="calibration-ok"
        >
          Valider
        </button>
      </form>
    </Dialog>
  );
}
