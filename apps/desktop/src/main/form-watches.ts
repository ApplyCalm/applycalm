// What hears of the forms the tabs' pages send: the lines of those the guard held for Send it, and
// what became of those the person sent (ARCHITECTURE §4.4; PRD, Journey B step 9).
import { formRead } from "@applycalm/browser-engine/form-answers";
import { FORM_READ, PRESS_SAID, pressTold, ToldSchema } from "@applycalm/browser-engine/press-said";
import { endSends } from "@applycalm/browser-engine/send-watch";
import { Schema } from "effect";
import { appHeldLines } from "./held-lines.ts";
import type { HeldJournal } from "./held-journal.ts";
import { hearPages } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import { sentForms, type SentOptions } from "./sent-forms.ts";
import { cleanup } from "./turn-ends.ts";
import { pageWork } from "./under-way.ts";

type Told = Omit<SentOptions, "runs" | "underWay"> & { readonly journal: HeldJournal };

/** The held forms' lines, and what the tabs tell. `runs` is undefined until they are served. */
export function formWatches(told: Told, runs: () => JobRuns | undefined) {
  const held = appHeldLines(runs, told);
  hearPages(PRESS_SAID, ToldSchema, pressTold);
  hearPages(FORM_READ, Schema.Null, formRead);
  const sends = sentForms({ ...told, runs, underWay: pageWork });
  // The turns stop first, as a site may still answer meanwhile.
  const quit = (stopping?: Promise<void>) => cleanup([() => held.quit(stopping), endSends]);
  return { held: { ...held, quit }, watches: { forms: held.watch, sends } };
}
