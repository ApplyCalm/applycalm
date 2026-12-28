// What a restart brings back of the CV import, and what a quit would lose (ARCHITECTURE §7, step 1).
// Only the page or the answers of a CV built with the agent are on the disk.
import type { CvImport } from "./cv-files.ts";
import { type GivenText, isGiven } from "./cv-given.ts";
import type { GivenDraft } from "./cv-given-draft.ts";
import type { ImportFlow } from "./cv-import-flow.ts";
import type { KeptOptions, Phase } from "./cv-import-kept.ts";

interface Held {
  readonly files: () => CvImport;
  readonly phase: () => Phase;
}

/** What a restart brings back of the page or the answers `hand` holds, or nothing of files. */
function draftIn(hand: Held, flow: ImportFlow): GivenDraft | undefined {
  const given = hand.files().read().find(isGiven);
  if (given === undefined) return undefined;
  const phase = hand.phase();
  const found = phase.kind === "review" ? flow.found() : undefined;
  if (phase.kind !== "review" || found === undefined) return { given };
  const { proposal, notes = { unsaid: [], openEnds: {}, under: {} } } = found;
  return { given, found: { proposal, notes, values: Object.fromEntries(phase.values) } };
}

/** Writes what a restart brings back, and nothing of an import that never had any. */
export function draftsOf({ draft: drafts, flow }: KeptOptions) {
  let drafted = false;
  return {
    /** The disk has one from before, which goes with its import. */
    had: () => {
      drafted = true;
    },
    write: (hand: Held) => {
      const draft = draftIn(hand, flow);
      if (draft !== undefined || drafted) drafts?.keep(draft);
      drafted = draft !== undefined;
    },
    safe: () => drafts?.safe() ?? false,
  };
}

/**
 * What a quit now would lose. What a CV is built from with the agent is there after a restart, once
 * its last write was good.
 */
export function lost(hand: Held, given: GivenText | undefined, safe: boolean) {
  const { kind } = hand.phase();
  if (kind === "reading") return given && safe ? undefined : "reading";
  if (given !== undefined) return safe ? undefined : "review";
  return kind === "review" ? "review" : undefined;
}
