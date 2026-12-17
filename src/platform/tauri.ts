import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, message, open, save } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import { fileName, type PickedFile, type Platform } from "./platform";

async function readPaths(paths: string[]): Promise<PickedFile[]> {
  return Promise.all(
    paths.map(async (path) => ({ name: fileName(path), path, bytes: await readFile(path) })),
  );
}

/** Desktop implementation: native dialogs and direct file access. */
export const tauriPlatform: Platform = {
  kind: "desktop",

  async pickFiles({ multiple, filters }) {
    const selected = await open({ multiple, directory: false, filters });
    if (!selected) return [];
    return readPaths(Array.isArray(selected) ? selected : [selected]);
  },

  async saveFile(bytes, { suggestedName, path, saveAs, filters }) {
    let target = saveAs ? undefined : path;
    if (!target) {
      const chosen = await save({ defaultPath: suggestedName, filters });
      if (!chosen) return null;
      target = chosen;
    }
    await writeFile(target, bytes);
    return { name: fileName(target), path: target };
  },

  confirm(text, title = "Quoter Plan B") {
    return ask(text, { title, kind: "warning", okLabel: "Continuer", cancelLabel: "Annuler" });
  },

  async alert(text, title = "Quoter Plan B") {
    await message(text, { title, kind: "error" });
  },

  setTitle(title) {
    getCurrentWindow()
      .setTitle(title)
      .catch(() => undefined);
  },

  onCloseRequested(hasUnsavedChanges) {
    const appWindow = getCurrentWindow();
    let unlisten: (() => void) | null = null;
    let disposed = false;
    appWindow
      .onCloseRequested(async (event) => {
        if (!hasUnsavedChanges()) return;
        event.preventDefault();
        const quit = await tauriPlatform.confirm(
          "Des modifications ne sont pas enregistrées. Quitter quand même ?",
        );
        if (quit) await appWindow.destroy();
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },

  onFilesDropped(handler) {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "drop" && event.payload.paths.length) {
          readPaths(event.payload.paths).then(handler);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
};
