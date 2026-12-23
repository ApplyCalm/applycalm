// Approve CV (ARCHITECTURE §7, steps 3 and 4): the chosen CV with the changes kept, as resume.pdf
// in the application's folder, beside resume.json and, where a PDF loses letters, resume.docx (§12.4). The JSON
// keeps the card as approved, so a later edit of My profile leaves that record (Questions 13).
import type { RunEvent } from "@applycalm/core/run-events";
import type { FontFile } from "@applycalm/resume-engine/print";
import type { i18n } from "i18next";
import type { CvApproval, JobView } from "../shared/job.ts";
import { type Asker, checkStill, THE_PAGE } from "./asker.ts";
import { CvChanged, saveApproval, toApprove, waitingCard } from "./cv-approval.ts";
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
  const { application, kept, revision } = request;
  try {
    const approval = await files.workspace(
      toApprove(Number(application), kept, files.messages, revision),
    );
    const pdf = await printCv(approval.printed, await files.faces());
    // The person can remove the phone that asked while the CV prints.
    checkStill(asker);
    await files.workspace(saveApproval(files.folder, files.messages, approval, pdf));
    return true;
  } catch (error) {
    if (error instanceof CvChanged) return false;
    throw error;
  }
}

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
  if (last.kind === "tailor")
    return files.workspace(waitingCard(last.cv, last.patches, files.messages));
  return savedCard(files.workspace, files.folder, id);
}
