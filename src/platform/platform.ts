/** A file read from disk or from the browser. */
export interface PickedFile {
  name: string;
  bytes: Uint8Array;
  /** Absolute path, when the platform exposes one (desktop app). */
  path?: string;
}

export interface SaveTarget {
  name: string;
  path?: string;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

/**
 * File and window services. The desktop app uses native dialogs and the file system;
 * the browser build (development, end-to-end tests) uses file inputs and downloads.
 */
export interface Platform {
  readonly kind: "desktop" | "browser";
  pickFiles(options: { multiple: boolean; filters: FileFilter[] }): Promise<PickedFile[]>;
  /**
   * Saves bytes. Without `path`, or with `saveAs`, asks where to save. Returns the
   * target written, or null when cancelled.
   */
  saveFile(
    bytes: Uint8Array,
    options: { suggestedName: string; path?: string; saveAs?: boolean; filters: FileFilter[] },
  ): Promise<SaveTarget | null>;
  confirm(message: string, title?: string): Promise<boolean>;
  alert(message: string, title?: string): Promise<void>;
  setTitle(title: string): void;
  /** Asks for confirmation before the window closes while `hasUnsavedChanges()` is true. */
  onCloseRequested(hasUnsavedChanges: () => boolean): () => void;
  /** Files dropped on the window. */
  onFilesDropped(handler: (files: PickedFile[]) => void): () => void;
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
