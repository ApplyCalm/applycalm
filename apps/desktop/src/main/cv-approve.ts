// Approve CV (ARCHITECTURE §7, steps 3 and 4): the chosen CV with the changes kept, as resume.pdf
// beside resume.json, and resume.docx where a PDF loses letters (§12.4). The JSON keeps the card as
// approved, so a later edit of My profile leaves that record (Questions 13).
import { originalBytes, originalOf } from "@applycalm/core/cv-originals";
import type { RunEvent } from "@applycalm/core/run-events";
import type { FontFile } from "@applycalm/resume-engine/print";
import type { i18n } from "i18next";
import type { CvApproval, JobView } from "../shared/job.ts";
import { type Asker, checkStill, THE_PAGE } from "./asker.ts";
import { CvChanged, saveApproval, toApprove, waitingCard, withOwnFile } from "./cv-approval.ts";
import { savedCard } from "./cv-saved.ts";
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

/** Report an edit separately so the page can explain it even before the card refreshes. */
export async function approveCv(
  files: TailoredFiles,
  request: CvApproval,
  asker: Asker = THE_PAGE,
): Promise<boolean> {
  const { application, kept, revision, own } = request;
  try {
    const reviewed = await files.workspace(
      toApprove(Number(application), kept, files.messages, revision),
    );
    const approval = own ? await withOwnFile(files, reviewed) : reviewed;
    const pdf = await printCv(reviewed.printed, await files.faces());
    // The person can remove the phone that asked while the CV prints.
    checkStill(asker);
    await files.workspace(saveApproval(files.folder, files.messages, approval, pdf));
    return true;
  } catch (error) {
    if (error instanceof CvChanged) return false;
    throw error;
  }
}

/** The card that waits, with the person's own file of its CV while the app still has it. */
async function waitingView(files: TailoredFiles, { cv, patches }: Waiting) {
  const card = await files.workspace(waitingCard(cv, patches, files.messages));
  const kept = await files.workspace(originalOf(cv));
  if (card === null || kept === undefined) return card;
  if ((await files.workspace(originalBytes(files.folder, kept))) === null) return card;
  const { name, hasText, goes } = kept;
  return { ...card, original: { cv: String(cv), name, hasText, goes } };
}

type Waiting = Extract<RunEvent, { kind: "tailor" }>;
type Tailored = Extract<RunEvent, { kind: "tailor" | "tailorApproved" }>;

/**
 * The card of application `id`'s last tailoring: as approved, from resume.json, or, while it
 * waits, from the profile as it is now. Nothing before a tailoring kept its changes, and nothing
 * when resume.json is gone, as from a copy restored without it: the feed then says so.
 */
export async function tailoredView(
  files: TailoredFiles,
  id: number,
  events: readonly RunEvent[],
): Promise<JobView["tailored"]> {
  const last = events.findLast(
    (event): event is Tailored => event.kind === "tailor" || event.kind === "tailorApproved",
  );
  if (last === undefined) return null;
  if (last.kind === "tailor") return waitingView(files, last);
  return savedCard(files.workspace, files.folder, id);
}
