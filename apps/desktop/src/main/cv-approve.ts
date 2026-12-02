// Approve CV (ARCHITECTURE §7, steps 3 and 4): the chosen CV with the changes kept, as resume.pdf
// in the application's folder, beside resume.json and an Arabic CV's resume.docx (§12.4). The JSON
// keeps the card as approved, so a later edit of My profile leaves that record (Questions 13).
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applicationFolder } from "@applycalm/core/applications";
import { listCvs } from "@applycalm/core/cvs";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { RunEvent } from "@applycalm/core/run-events";
import { approveTailoring, NoTailoringWaiting, waitingTailoring } from "@applycalm/core/tailor";
import { cvDocx } from "@applycalm/resume-engine/docx";
import type { Patch } from "@applycalm/resume-engine/patches";
import type { FontFile } from "@applycalm/resume-engine/print";
import { Effect, Schema } from "effect";
import type { i18n } from "i18next";
import { PrintableCvSchema } from "../shared/cv-sheet.ts";
import { type TailoredCv, TailoredCvSchema } from "../shared/job.ts";
import { cvWords } from "./cv-printable.ts";
import { tailoredCard, tailoredPrint } from "./cv-tailored.ts";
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

const SAVED = "resume.json";
/** What resume.json holds: the CV as printed, and its card as the person approved it. */
const parseSaved = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ printed: PrintableCvSchema, card: TailoredCvSchema })),
);

/** CV `id` and the profile it is built on, with its language's words. */
const sourceOf = (id: number, messages: i18n) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((found) => found.id === id);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${id} to tailor.`));
    const [profile, entries] = [yield* loadProfile, yield* listEntries];
    return { cv, profile, entries, words: cvWords(messages, cv.language) };
  });

/** The folder of application `id`, which recording its job made. */
const folderOf = (folder: string, id: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(id);
    if (dir === null) return yield* Effect.die(new Error(`Application ${id} has no folder.`));
    return join(folder, dir);
  });

/** The tailoring of `application` that waits on the person, its CV and the application's folder. */
const toApprove = (files: TailoredFiles, application: number) =>
  Effect.gen(function* () {
    const waiting = yield* waitingTailoring(application);
    if (waiting === undefined) return yield* new NoTailoringWaiting({ id: application });
    const source = yield* sourceOf(waiting.cv, files.messages);
    return { waiting, source, at: yield* folderOf(files.folder, application) };
  });

/** Saves the CV with the changes `kept`, by their places, and keeps the approval. */
export async function approveCv(
  files: TailoredFiles,
  application: number,
  kept: readonly number[],
): Promise<void> {
  const { waiting, source, at } = await files.workspace(toApprove(files, application));
  const printed = tailoredPrint(source, waiting.patches, kept);
  const card = tailoredCard(source, waiting.patches);
  await writeFile(join(at, "resume.pdf"), await printCv(printed, await files.faces()));
  if (printed.language === "ar") await writeFile(join(at, "resume.docx"), cvDocx(printed));
  await writeFile(join(at, SAVED), `${JSON.stringify({ printed, card }, null, 2)}\n`);
  await files.workspace(approveTailoring(application, kept, "resume.pdf"));
}

type Tailored = Extract<RunEvent, { kind: "tailor" | "tailorApproved" }>;

/** The card of the CV `cv` that `patches` change, from the profile as it is now. */
const waitingCard = (files: TailoredFiles, cv: number, patches: readonly Patch[]) =>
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
