import { emptyProject, type Project } from "../core/model";
import { PROJECT_EXTENSION, packProject, unpackProject } from "../core/projectFile";
import { reportToCsv } from "../core/report";
import { closeAllDocuments, importPlanFile, openDocument } from "../plan/documents";
import { type PickedFile, platform } from "../platform";
import { isDirty, useEditor } from "./store";

/** File-level commands: new, open, save, add plans, export. */

export const PLAN_FILTERS = [
  { name: "Plans (PDF, images)", extensions: ["pdf", "png", "jpg", "jpeg", "gif", "bmp", "webp"] },
];
const PROJECT_FILTERS = [{ name: "Projet Quoter Plan B", extensions: [PROJECT_EXTENSION] }];
const CSV_FILTERS = [{ name: "CSV (Excel)", extensions: ["csv"] }];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function withBusy<T>(label: string, task: () => Promise<T>): Promise<T | undefined> {
  useEditor.getState().set({ busy: label });
  try {
    return await task();
  } catch (error) {
    await platform.alert(errorMessage(error));
    return undefined;
  } finally {
    useEditor.getState().set({ busy: null });
  }
}

/** Asks before discarding unsaved changes; true when it is fine to go on. */
async function confirmDiscard(): Promise<boolean> {
  if (!isDirty(useEditor.getState())) return true;
  return platform.confirm("Des modifications ne sont pas enregistrées. Les abandonner ?");
}

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "projet";
}

export async function newProject(): Promise<void> {
  if (!(await confirmDiscard())) return;
  await closeAllDocuments();
  useEditor.getState().reset(emptyProject(), new Map(), { path: null, name: null });
}

async function loadProjectFile(file: PickedFile): Promise<void> {
  const { project, files } = unpackProject(file.bytes);
  await closeAllDocuments();
  for (const doc of project.documents) {
    const bytes = files.get(doc.id);
    if (bytes) await openDocument(doc, bytes);
  }
  useEditor.getState().reset(project, files, { path: file.path ?? null, name: file.name });
}

export async function openProject(): Promise<void> {
  if (!(await confirmDiscard())) return;
  const [file] = await platform.pickFiles({ multiple: false, filters: PROJECT_FILTERS });
  if (!file) return;
  await withBusy("Ouverture du projet…", () => loadProjectFile(file));
}

/** Adds plan files to the current project; the first plan names an untitled project. */
async function addPlanFiles(files: PickedFile[]): Promise<void> {
  const errors: string[] = [];
  let firstNewPageId: string | null = null;
  for (const file of files) {
    try {
      const { document, pages } = await importPlanFile(file.name, file.bytes);
      const state = useEditor.getState();
      state.files.set(document.id, file.bytes);
      firstNewPageId ??= pages[0]?.id ?? null;
      state.commit((project: Project) => ({
        ...project,
        name:
          project.documents.length === 0 && project.name === emptyProject().name
            ? document.fileName.replace(/\.[^.]+$/, "")
            : project.name,
        documents: [...project.documents, document],
        pages: [...project.pages, ...pages],
      }));
    } catch (error) {
      errors.push(errorMessage(error));
    }
  }
  if (firstNewPageId) useEditor.getState().setPage(firstNewPageId);
  if (errors.length) await platform.alert(errors.join("\n"));
}

export async function addPlans(): Promise<void> {
  const files = await platform.pickFiles({ multiple: true, filters: PLAN_FILTERS });
  if (!files.length) return;
  await withBusy("Import des plans…", () => addPlanFiles(files));
}

/** Dropped files: a project file opens, plans are added. */
export async function handleDroppedFiles(files: PickedFile[]): Promise<void> {
  const projectFile = files.find((f) => f.name.toLowerCase().endsWith(`.${PROJECT_EXTENSION}`));
  if (projectFile) {
    if (!(await confirmDiscard())) return;
    await withBusy("Ouverture du projet…", () => loadProjectFile(projectFile));
    return;
  }
  await withBusy("Import des plans…", () => addPlanFiles(files));
}

export async function saveProject(saveAs = false): Promise<boolean> {
  const state = useEditor.getState();
  if (state.project.documents.length === 0) {
    await platform.alert("Ajoutez au moins un plan avant d'enregistrer.");
    return false;
  }
  const result = await withBusy("Enregistrement…", async () => {
    const bytes = packProject(state.project, state.files);
    const target = await platform.saveFile(bytes, {
      suggestedName:
        state.fileName ?? `${sanitizeFileName(state.project.name)}.${PROJECT_EXTENSION}`,
      path: state.filePath ?? undefined,
      saveAs,
      filters: PROJECT_FILTERS,
    });
    if (!target) return false;
    useEditor.getState().markSaved({ path: target.path ?? null, name: target.name });
    return true;
  });
  return result ?? false;
}

export async function exportCsv(): Promise<void> {
  const { project } = useEditor.getState();
  await withBusy("Export…", async () => {
    const bytes = new TextEncoder().encode(reportToCsv(project));
    await platform.saveFile(bytes, {
      suggestedName: `${sanitizeFileName(project.name)} - métré.csv`,
      saveAs: true,
      filters: CSV_FILTERS,
    });
  });
}
