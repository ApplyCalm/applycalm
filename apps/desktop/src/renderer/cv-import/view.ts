// What the CV import page shows at each step, and what its buttons do. The preview pages pass
// made-up data and no actions; the live screen passes the main process's answers.
import type { RefusedReason } from "../../shared/import.ts";
import type { ImportReview, ImportSave } from "../../shared/import-review.ts";
import { sameFallback } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";

/** Where a file is: read, being sorted, or a file that cannot be used, and why. */
export type ReadState =
  | "read"
  | "sorting"
  | "pictures"
  | "unopened"
  | "notCv"
  | "tooBig"
  | "tooMany"
  | "added";

export interface ImportFile {
  readonly id: string;
  readonly name: string;
  /** Left out for a file that is neither. */
  readonly kind?: "PDF" | "DOCX";
  /** Left out for a file that never opened. */
  readonly kilobytes?: number;
  readonly state: ReadState;
}

/**
 * How far the import has come: no file yet, files read and waiting for Read my CVs, the agent's
 * run, the question about another provider, a run Codex refused or that found nothing, a step that
 * failed, or what the agent found.
 */
export type ImportView =
  | { readonly step: "choose" }
  | { readonly step: "ready"; readonly files: readonly ImportFile[] }
  | { readonly step: "reading"; readonly files: readonly ImportFile[] }
  | {
      readonly step: "provider";
      readonly files: readonly ImportFile[];
      readonly provider: string;
      /** ApplyCalm cannot tell the provider's address, so it asks before every run. */
      readonly eachTime?: true;
    }
  | {
      readonly step: "refused";
      readonly files: readonly ImportFile[];
      readonly reason: Exclude<RefusedReason, "provider">;
      /** For `usageLimit`: when the limit resets, where the tool said. */
      readonly resetsAt?: Date;
    }
  /** The agent changed since the page named it, so nothing was sent. */
  | { readonly step: "agentChanged"; readonly files: readonly ImportFile[] }
  | { readonly step: "nothing"; readonly files: readonly ImportFile[] }
  /** A step that failed in the app itself, with nothing saved. */
  | { readonly step: "failed"; readonly files: readonly ImportFile[] }
  | {
      readonly step: "review";
      readonly review: ImportReview;
      /** Save failed, and what the person changed is still on the page. */
      readonly saveFailed?: true;
    };

/** What the page's buttons do. The preview pages pass none, so their buttons do nothing. */
export interface ImportActions {
  /** Opens the system's file dialog. */
  readonly choose: () => void;
  readonly drop: (files: readonly File[]) => void;
  readonly remove: (id: string) => void;
  readonly find: () => void;
  readonly confirmProvider: () => void;
  /** Ends the agent's run, which keeps nothing, and goes back to the files. */
  readonly stop: () => void;
  /** Saves what the person kept of the review. */
  readonly save: (input: ImportSave) => void;
}

/** The steps whose main action is Read my CVs. */
export const BEFORE_RUN: ReadonlySet<ImportView["step"]> = new Set([
  "ready",
  "refused",
  "agentChanged",
  "nothing",
  "failed",
]);

/**
 * Where the agent found an entry, as its row says it: in both files, merged into one, or in one
 * of them. An entry that names no file says nothing about where it came from.
 */
export function sourceOf(
  files: readonly string[],
): { readonly both: true } | { readonly only: string } | undefined {
  const [only] = files;
  if (only === undefined) return undefined;
  return files.length > 1 ? { both: true } : { only };
}

/** The names of the review's fields, by which Save reads what the person left in each. */
export const FIELD = {
  cvName: (at: number) => `cv-${at}-name`,
  cvTitle: (at: number) => `cv-${at}-title`,
  contact: (field: string) => `contact-${field}`,
  /** The name the person writes when no file and no profile gives one. */
  fullName: "full-name",
  keep: (id: string) => `keep-${id}`,
  /** An entry's name, lines and skills, as the person edits them in place. */
  entryName: (id: string) => `entry-${id}-name`,
  entryText: (id: string) => `entry-${id}-text`,
  entrySkills: (id: string) => `entry-${id}-skills`,
} as const;

/** The review's fields as they start: what the agent found, the first of each fact, every entry ticked. */
export function startingFields(review: ImportReview): Readonly<Record<string, string>> {
  return Object.fromEntries([
    ...review.cvs.flatMap((cv, at) => [
      [FIELD.cvName(at), cv.name],
      [FIELD.cvTitle(at), cv.title],
    ]),
    ...review.contact.map((choice) => [FIELD.contact(choice.field), choice.choices[0] ?? ""]),
    ...review.groups.flatMap((group) =>
      group.entries.flatMap((entry) => [
        [FIELD.keep(entry.id), "on"],
        [FIELD.entryName(entry.id), entry.title],
        [FIELD.entryText(entry.id), entry.text],
        // The person edits this text, so it takes the commas the skills hint asks for.
        [FIELD.entrySkills(entry.id), entry.skills.join(", ")],
      ]),
    ),
  ]);
}

export function forProvider(
  view: ImportView,
  openCodeModel: string | undefined,
  askedBy?: string,
  current?: string,
): ImportView {
  return view.step === "provider" && (openCodeModel || askedBy !== current)
    ? { step: "ready", files: view.files }
    : view;
}

/** The page once the person picked `now` in place of `since`, the usual agent as a notice came. */
export const afterPick = (view: ImportView, since: Agent, now: Agent): ImportView =>
  (view.step === "refused" || view.step === "agentChanged") && !sameFallback(since, now)
    ? { step: "ready", files: view.files }
    : view;
