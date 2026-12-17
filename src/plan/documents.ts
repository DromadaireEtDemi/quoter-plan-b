import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { DocumentKind, Page, PlanDocument } from "../core/model";
import { newId } from "../core/ops";

GlobalWorkerOptions.workerSrc = workerUrl;

const assetUrl = (dir: string): string =>
  new URL(`${import.meta.env.BASE_URL}pdfjs/${dir}/`, document.baseURI).href;

export class UnsupportedFileError extends Error {}

type Loaded =
  | {
      kind: "pdf";
      task: PDFDocumentLoadingTask;
      pdf: PDFDocumentProxy;
      pages: Map<number, Promise<PDFPageProxy>>;
    }
  | { kind: "image"; url: string; width: number; height: number };

/** Plan documents opened in this session, by document id. */
const registry = new Map<string, Promise<Loaded>>();

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
};

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((b, i) => bytes[offset + i] === b);
}

/** Detects the file type from its first bytes, falling back to the extension. */
export function detectType(
  fileName: string,
  bytes: Uint8Array,
): { kind: DocumentKind; mimeType: string } {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46]))
    return { kind: "pdf", mimeType: "application/pdf" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return { kind: "image", mimeType: "image/png" };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { kind: "image", mimeType: "image/jpeg" };
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return { kind: "image", mimeType: "image/gif" };
  if (startsWith(bytes, [0x42, 0x4d])) return { kind: "image", mimeType: "image/bmp" };
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { kind: "image", mimeType: "image/webp" };
  }
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) {
    throw new UnsupportedFileError(
      `« ${fileName} » est un TIFF : format pas encore pris en charge.`,
    );
  }
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "pdf") return { kind: "pdf", mimeType: "application/pdf" };
  if (IMAGE_TYPES[extension]) return { kind: "image", mimeType: IMAGE_TYPES[extension] };
  throw new UnsupportedFileError(
    `« ${fileName} » n'est pas un plan lisible (PDF, PNG, JPG, GIF, BMP ou WebP).`,
  );
}

async function loadPdf(bytes: Uint8Array): Promise<Loaded> {
  const task = getDocument({
    // pdf.js transfers its input to the worker: give it a copy so the original stays usable.
    data: bytes.slice(),
    cMapUrl: assetUrl("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: assetUrl("standard_fonts"),
    wasmUrl: assetUrl("wasm"),
    iccUrl: assetUrl("iccs"),
  });
  const pdf = await task.promise;
  return { kind: "pdf", task, pdf, pages: new Map() };
}

async function loadImage(bytes: Uint8Array, mimeType: string): Promise<Loaded> {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mimeType }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new UnsupportedFileError("Image illisible ou corrompue.");
  }
  return { kind: "image", url, width: image.naturalWidth, height: image.naturalHeight };
}

/** Opens a document's bytes once per session; later calls reuse the first load. */
export function openDocument(doc: PlanDocument, bytes: Uint8Array): Promise<Loaded> {
  let loaded = registry.get(doc.id);
  if (!loaded) {
    loaded = doc.kind === "pdf" ? loadPdf(bytes) : loadImage(bytes, doc.mimeType);
    loaded.catch(() => registry.delete(doc.id));
    registry.set(doc.id, loaded);
  }
  return loaded;
}

export function getLoaded(documentId: string): Promise<Loaded> | undefined {
  return registry.get(documentId);
}

export async function getPdfPage(
  documentId: string,
  pageIndex: number,
): Promise<PDFPageProxy | null> {
  const loaded = await registry.get(documentId);
  if (loaded?.kind !== "pdf") return null;
  let page = loaded.pages.get(pageIndex);
  if (!page) {
    page = loaded.pdf.getPage(pageIndex + 1);
    loaded.pages.set(pageIndex, page);
  }
  return page;
}

export async function getImageUrl(documentId: string): Promise<string | null> {
  const loaded = await registry.get(documentId);
  return loaded?.kind === "image" ? loaded.url : null;
}

/** Releases every open document (when a project is closed). */
export async function closeAllDocuments(): Promise<void> {
  const all = [...registry.values()];
  registry.clear();
  for (const entry of all) {
    try {
      const loaded = await entry;
      if (loaded.kind === "pdf") await loaded.task.destroy();
      else URL.revokeObjectURL(loaded.url);
    } catch {
      // A document that failed to load holds nothing to release.
    }
  }
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

/** Reads a plan file and describes its document and pages for the project. */
export async function importPlanFile(
  fileName: string,
  bytes: Uint8Array,
): Promise<{ document: PlanDocument; pages: Page[] }> {
  const type = detectType(fileName, bytes);
  const document: PlanDocument = { id: newId(), fileName, ...type };
  const loaded = await openDocument(document, bytes);
  const name = baseName(fileName);
  if (loaded.kind === "image") {
    return {
      document,
      pages: [
        {
          id: newId(),
          documentId: document.id,
          pageIndex: 0,
          name,
          width: loaded.width,
          height: loaded.height,
          rotation: 0,
          scale: null,
        },
      ],
    };
  }
  const pages: Page[] = [];
  for (let i = 0; i < loaded.pdf.numPages; i++) {
    const pdfPage = await getPdfPage(document.id, i);
    if (!pdfPage) continue;
    const viewport = pdfPage.getViewport({ scale: 1 });
    pages.push({
      id: newId(),
      documentId: document.id,
      pageIndex: i,
      name: loaded.pdf.numPages > 1 ? `${name} - ${i + 1}` : name,
      width: viewport.width,
      height: viewport.height,
      rotation: 0,
      scale: null,
    });
  }
  return { document, pages };
}
