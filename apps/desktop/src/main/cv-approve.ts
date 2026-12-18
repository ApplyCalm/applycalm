// Approve CV (ARCHITECTURE §7, steps 3 and 4): the chosen CV with the changes kept, as resume.pdf
// in the application's folder, beside resume.json and an Arabic CV's resume.docx (§12.4). The JSON
// keeps the card as approved, so a later edit of My profile leaves that record (Questions 13).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RunEvent } from "@applycalm/core/run-events";
import type { BoundPatch } from "@applycalm/resume-engine/patches";
import type { FontFile } from "@applycalm/resume-engine/print";
import { Effect } from "effect";
import type { i18n } from "i18next";
import type { TailoredCv } from "../shared/job.ts";
import { saveApproval, sourceOf, toApprove } from "./cv-approval.ts";
import { folderOf, parseSaved, SAVED } from "./cv-saved.ts";
import { tailoredCard } from "./cv-tailored.ts";
import { printCv } from "./print-cv.ts";
import type { Workspace } from "./workspace.ts";

/** Where the tailored CV's files go, and what prints them. */
export interface TailoredFiles {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** The main process's messages, which hold each CV language's words. */
  readonly messages: i18n;
  readonly faces: () => Promise<FontFile[]>;
}

/** Saves the CV with the changes `kept`, by their places, and keeps the approval. */
export async function approveCv(
  files: TailoredFiles,
  application: number,
  kept: readonly number[],
): Promise<void> {
  const approval = await files.workspace(toApprove(application, kept, files.messages));
  const pdf = await printCv(approval.printed, await files.faces());
  await files.workspace(saveApproval(files.folder, files.messages, approval, pdf));
}

type Tailored = Extract<RunEvent, { kind: "tailor" | "tailorApproved" }>;

/** The card of the CV `cv` that `patches` change, from the profile as it is now. */
const waitingCard = (files: TailoredFiles, cv: number, patches: readonly BoundPatch[]) =>
  Effect.map(sourceOf(cv, files.messages), (source) => tailoredCard(source, patches));

/**
 * The card of application `id`'s last tailoring: as approved, from resume.json, or, while it
 * waits, from the profile as it is now. Nothing before a tailoring kept its changes.
 */
export async function tailoredView(
  files: TailoredFiles,
  id: number,
  events: readonly RunEvent[],
): Promise<TailoredCv | null> {
  const last = events.findLast(
    (event): event is Tailored => event.kind === "tailor" || event.kind === "tailorApproved",
  );
  if (last === undefined) return null;
  if (last.kind === "tailor") return files.workspace(waitingCard(files, last.cv, last.patches));
  const at = await files.workspace(folderOf(files.folder, id));
  return parseSaved(await readFile(join(at, SAVED), "utf8")).card;
}
