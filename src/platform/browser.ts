import type { PickedFile, Platform } from "./platform";

async function readFiles(list: FileList | File[]): Promise<PickedFile[]> {
  return Promise.all(
    Array.from(list).map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );
}

/** Browser implementation: file input to open, download to save. */
export const browserPlatform: Platform = {
  kind: "browser",

  pickFiles({ multiple, filters }) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = multiple;
      input.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(",");
      input.style.display = "none";
      input.addEventListener("change", () => {
        const files = input.files;
        input.remove();
        resolve(files ? readFiles(files) : []);
      });
      input.addEventListener("cancel", () => {
        input.remove();
        resolve([]);
      });
      document.body.appendChild(input);
      input.click();
    });
  },

  async saveFile(bytes, { suggestedName }) {
    const url = URL.createObjectURL(new Blob([bytes.slice()]));
    const link = document.createElement("a");
    link.href = url;
    link.download = suggestedName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { name: suggestedName };
  },

  async confirm(message) {
    return window.confirm(message);
  },

  async alert(message) {
    window.alert(message);
  },

  setTitle(title) {
    document.title = title;
  },

  onCloseRequested(hasUnsavedChanges) {
    const handler = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  },

  onFilesDropped(handler) {
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      readFiles(event.dataTransfer.files).then(handler);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  },
};
