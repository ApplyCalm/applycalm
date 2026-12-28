// What the CV import page shows at each step, and what its buttons do. The preview pages pass
// made-up data and no actions; the live screen passes the main process's answers.
import type { RefusedReason } from "../../shared/import.ts";
import type { AgentStep } from "@applycalm/core/run-events";
import type { ImportReview, ImportSave } from "../../shared/import-review.ts";
import type { ImportRan } from "../../shared/import-state.ts";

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

/** What a CV built with the agent is made from, in the place of files. */
export type GivenKind = "page" | "answers";

export interface ImportFile {
  readonly id: string;
  readonly name: string;
  /** Left out for a file that is neither. */
  readonly kind?: "PDF" | "DOCX";
  /** The person's page or their answers, which are no file. */
  readonly given?: GivenKind;
  /** Left out for a file that never opened. */
  readonly kilobytes?: number;
  readonly state: ReadState;
}

/**
 * How far the import has come: no file yet, files read and waiting for Read my CVs, the agent's
 * run, the question about another provider, a run Codex refused or that found nothing, files held back
 * as the AI changed, a step that failed, an import that could not be read, or what the agent found.
 */
export type ImportView =
  | { readonly step: "choose"; readonly opening?: true }
  | {
      readonly step: "ready";
      readonly files: readonly ImportFile[];
      /** More files are being opened, so Read my CVs waits. */
      readonly opening?: true;
      /** The person has just stopped a run. */
      readonly stopped?: true;
    }
  | {
      readonly step: "reading";
      readonly files: readonly ImportFile[];
      /** Left out until the main process says that the run began. */
      readonly since?: Date;
      /** The person pressed Stop, and the AI's program has not ended yet. */
      readonly stopping?: true;
    }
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
      /** For `cliFailed`: where the provider's own tool stopped. */
      readonly stoppedAt?: AgentStep;
      /** The AI that ran, which Settings may no longer name. A preview page leaves it to them. */
      readonly ran?: ImportRan;
    }
  /** The agent changed since the page named it, so nothing was sent. */
  | { readonly step: "agentChanged"; readonly files: readonly ImportFile[] }
  | { readonly step: "nothing"; readonly files: readonly ImportFile[] }
  /** The import is there, and the page could not read it. */
  | { readonly step: "unread" }
  /** A step that failed in the app itself, with nothing saved. */
  | { readonly step: "failed"; readonly files: readonly ImportFile[] }
  | {
      readonly step: "review";
      readonly review: ImportReview;
      /** Tells this review from one of another run. */
      readonly id: number;
      /** What the person changed in it before, each field by its name. */
      readonly values: Readonly<Record<string, string>>;
      /** The names of the files no CV came from. */
      readonly leftOut: readonly string[];
      readonly given?: GivenKind;
      /** Save failed, and what the person changed is still on the page. */
      readonly saveFailed?: true;
      /** Save is under way, so nothing may change the review or set it aside. */
      readonly saving?: true;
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
  /** Keeps a change to the review, for when the person comes back to it. */
  readonly change: (field: string, value: string) => void;
  /** Goes from a review back to its files. */
  readonly startOver: () => void;
  readonly removeAll: () => void;
  /** Reads the import again after the page could not. */
  readonly readAgain: () => void;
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
