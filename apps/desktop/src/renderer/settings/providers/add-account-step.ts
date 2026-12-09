import type { CodexView } from "./provider-status.ts";

/** Where Add account's dialog stands, as T3 Code's `AddCodexAccountDialog`. */
export interface AddStage {
  readonly open: boolean;
  /** Counts the openings, so each one starts with a new form. */
  readonly round: number;
  /** The account the dialog added, whose sign-in it then shows. */
  readonly added: string | undefined;
}

export const CLOSED: AddStage = { open: false, round: 0, added: undefined };

/** Closes the dialog. It keeps its round, so its form stays until it is opened again. */
export const shut = (stage: AddStage): AddStage => ({ ...stage, open: false });

export const opened = (stage: AddStage): AddStage => ({
  open: true,
  round: stage.round + 1,
  added: undefined,
});

export type AddStep = "closed" | "name" | "setup" | "done";

/**
 * The dialog's step: the name, then the added account's sign-in, and done once that account's
 * check says it is signed in, which closes the dialog by itself as T3 Code's does.
 */
export function addStep(stage: AddStage, view: CodexView | undefined): AddStep {
  if (!stage.open) return "closed";
  if (stage.added === undefined) return "name";
  if (view === undefined || view === "loading" || view === "failed") return "setup";
  return view.state === "ready" ? "done" : "setup";
}
