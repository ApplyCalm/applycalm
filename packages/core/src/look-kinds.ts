// The words a list of jobs is told in, in a file of its own that a page can load: the files that
// keep the lists reach the disk.
import { Schema } from "effect";

/**
 * How far a look came. `new` is one whose person has opened no page yet, `searching` one whose web
 * search is at work, and `stopped` one the person ended, or the app when it closed.
 */
export const LookStage = Schema.Literals([
  "new",
  "searching",
  "reading",
  "judging",
  "done",
  "stopped",
  "failed",
]);

/**
 * Why a page was not read as it was to be looked at again. `needsYes`: the person has not said yes
 * for lists on its site. `keptOff`: an organisation keeps the AI off it. One that asks for a password
 * has a mark of its own.
 */
export const PageTrouble = Schema.Literals([
  "notOpened",
  "noTab",
  "unreadable",
  "private",
  "noList",
  "needsYes",
  "keptOff",
]);
export type PageTrouble = typeof PageTrouble.Type;

/** A line on why a job fits or what it lacks, with the posting's words it stands on. */
export const Line = Schema.Struct({ text: Schema.String, quote: Schema.String });
