// The step the import page shows, from the import as the main process keeps it and from what the
// page alone knows: a step that failed on its way there, and one still under way.
import type { ImportState } from "../../shared/import-state.ts";
import { filesOf, viewOf } from "./live.ts";
import type { ImportView } from "./view.ts";

/** The import as it was last read, or that it could not be. */
export type Read = { readonly state: ImportState } | { readonly unread: true };

/** A step that failed on its way to the main process, which knows of every other failure itself. */
export type Failed = "step" | { readonly save: number } | undefined;

/** What is left to tell of `failed` as another step starts: a drop's failure waits for its turn. */
export const stillFailed = (failed: Failed, drops: number): Failed =>
  drops > 0 ? failed : undefined;

interface UnderWay {
  readonly failed: Failed;
  /** The page reads dropped files, before the main process hears of them. */
  readonly adding: boolean;
  /** A run was asked for, whenever the main process's word of it comes. */
  readonly finding: boolean;
  /** Stop was pressed, and nothing else since. */
  readonly stopped: boolean;
  readonly saving: boolean;
}

function reviewShown(
  view: Extract<ImportView, { step: "review" }>,
  { failed, saving }: UnderWay,
): ImportView {
  const saveFailed = typeof failed === "object" && failed.save === view.id;
  return {
    ...view,
    ...(saveFailed ? { saveFailed: true } : {}),
    ...(saving ? { saving: true } : {}),
  };
}

/** The import with what the page itself has under way in it. */
function viewWith(state: ImportState, { adding, finding, stopped }: UnderWay): ImportView {
  const view = viewOf(adding ? { ...state, opening: true } : state);
  // A run the main process has not told of yet, or one that Stop ended and whose program still ends.
  if (finding && view.step !== "reading") {
    const files = filesOf(state.files, true);
    return { step: "reading", files, ...(stopped ? { stopping: true } : {}) };
  }
  if (stopped && view.step === "reading") return { ...view, stopping: true };
  return stopped && view.step === "ready" ? { ...view, stopped: true } : view;
}

/** The Save that `state` tells of, when the page was open as it ended: it had `seen` its review. */
export function savedHere({ saved }: ImportState, seen: number | undefined) {
  return saved !== null && (saved.during || saved.review === seen) ? saved : undefined;
}

/** What the page shows, or undefined until the import is read. */
export function shownView(read: Read | undefined, underWay: UnderWay): ImportView | undefined {
  const { failed } = underWay;
  if (read === undefined) return failed === undefined ? undefined : { step: "failed", files: [] };
  // An import nobody can see keeps every step off the page, as Stop could end a finished one.
  if ("unread" in read) return { step: "unread" };
  const view = viewWith(read.state, underWay);
  if (view.step === "review") return reviewShown(view, underWay);
  // A drop that failed is told of once those after it are read, as they still show that they open.
  if (failed !== "step" || underWay.adding || view.step === "reading") return view;
  return { step: "failed", files: "files" in view ? view.files : [] };
}
