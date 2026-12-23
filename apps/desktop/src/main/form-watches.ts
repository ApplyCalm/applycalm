// What hears of the forms the tabs' pages send: the lines of those the guard held for Send it, and
// what became of those the person sent (ARCHITECTURE §4.4; PRD, Journey B step 9).
import { appHeldLines } from "./held-lines.ts";
import type { HeldJournal } from "./held-journal.ts";
import type { JobRuns } from "./job-run.ts";
import { sentForms, type SentOptions } from "./sent-forms.ts";
import { pageWork } from "./under-way.ts";

type Told = Omit<SentOptions, "runs" | "underWay"> & { readonly journal: HeldJournal };

/** The held forms' lines, and what the tabs tell. `runs` is undefined until they are served. */
export function formWatches(told: Told, runs: () => JobRuns | undefined) {
  const held = appHeldLines(runs, told);
  const sends = sentForms({ ...told, runs, underWay: pageWork });
  return { held, watches: { forms: held.watch, sends } };
}
