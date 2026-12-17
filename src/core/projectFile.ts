import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { z } from "zod";
import { PROJECT_VERSION, type Project } from "./model";

/**
 * Project file (.qpb): a zip holding `project.json` and the original plan files under
 * `files/<document id>`, so a project opens anywhere without broken links.
 */

export const PROJECT_EXTENSION = "qpb";

const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const unit = z.enum(["mm", "cm", "m"]);
const id = z.string().min(1);

const projectSchema = z.object({
  version: z.literal(PROJECT_VERSION),
  name: z.string(),
  display: z.object({ lengthUnit: unit, decimals: z.number().int().min(0).max(4) }),
  documents: z.array(
    z.object({
      id,
      fileName: z.string(),
      mimeType: z.string(),
      kind: z.enum(["pdf", "image"]),
    }),
  ),
  pages: z.array(
    z.object({
      id,
      documentId: id,
      pageIndex: z.number().int().min(0),
      name: z.string(),
      width: z.number().positive(),
      height: z.number().positive(),
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
      scale: z
        .object({
          metersPerUnit: z.number().positive(),
          source: z.discriminatedUnion("kind", [
            z.object({
              kind: z.literal("calibration"),
              p1: point,
              p2: point,
              realLength: z.number().positive(),
              unit,
            }),
            z.object({ kind: z.literal("ratio"), ratio: z.number().positive() }),
            z.object({ kind: z.literal("copy"), fromPageId: z.string() }),
          ]),
        })
        .nullable(),
    }),
  ),
  groups: z.array(
    z.object({
      id,
      name: z.string(),
      color: z.string(),
      kind: z.enum(["length", "area"]),
      visible: z.boolean(),
      height: z.number().positive().optional(),
    }),
  ),
  measurements: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        id,
        kind: z.literal("length"),
        pageId: id,
        groupId: id,
        label: z.string(),
        points: z.array(point).min(2),
        openings: z
          .array(
            z.object({
              id,
              label: z.string(),
              count: z.number().int().positive(),
              width: z.number().positive(),
              height: z.number().positive(),
            }),
          )
          .optional(),
      }),
      z.object({
        id,
        kind: z.literal("area"),
        pageId: id,
        groupId: id,
        label: z.string(),
        points: z.array(point).min(3),
        deductions: z.array(z.array(point).min(3)),
      }),
    ]),
  ),
});

export class ProjectFileError extends Error {}

export function packProject(project: Project, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    "project.json": [strToU8(JSON.stringify(project)), { level: 6 }],
  };
  for (const doc of project.documents) {
    const bytes = files.get(doc.id);
    if (!bytes) throw new ProjectFileError(`Fichier manquant pour « ${doc.fileName} ».`);
    entries[`files/${doc.id}`] = [bytes, { level: 0 }];
  }
  return zipSync(entries);
}

export function unpackProject(bytes: Uint8Array): {
  project: Project;
  files: Map<string, Uint8Array>;
} {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new ProjectFileError("Ce fichier n'est pas un projet Quoter Plan B.");
  }
  const json = entries["project.json"];
  if (!json) throw new ProjectFileError("Ce fichier n'est pas un projet Quoter Plan B.");
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(json));
  } catch {
    throw new ProjectFileError("Le projet est illisible (project.json invalide).");
  }
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProjectFileError(
      `Le projet est invalide : ${parsed.error.issues[0]?.message ?? "format inconnu"}.`,
    );
  }
  const project = parsed.data as Project;
  const files = new Map<string, Uint8Array>();
  for (const doc of project.documents) {
    const file = entries[`files/${doc.id}`];
    if (!file) throw new ProjectFileError(`Le plan « ${doc.fileName} » manque dans le projet.`);
    files.set(doc.id, file);
  }
  return { project, files };
}
