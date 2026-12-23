// The IPC handlers of the CV changes card: Approve CV and Send comments. Each parses what the page
// sends before it is used (rule 26).
import { askedTailoring } from "@applycalm/core/tailor-ask";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { CvAskSchema } from "../shared/cv-ask.ts";
import { CvApprovalSchema } from "../shared/job.ts";
import { approveCv } from "./cv-approve.ts";
import { askCvChanges } from "./cv-ask.ts";
import { handle } from "./ipc.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import { notePausedApproval } from "./job-next.ts";
import type { Current } from "./job-run.ts";
import { oneAtATime } from "./one-at-a-time.ts";

/** Serves the CV changes card. `goOn` starts the turn a decision of the person's makes due. */
export function serveTailored(
  window: BrowserWindow,
  services: JobServices,
  ordered: Ordered,
  goOn: (id: number, current: Current) => Promise<void>,
): void {
  const { runs } = services;
  const deciding = oneAtATime();
  // After a failed save the page reads the card again, which drops a change that no longer fits.
  // What the person decided starts the turn it makes due. Decisions go one at a time, so a second
  // approval finds the first kept and writes no file over its CV.
  const decided = (application: string, decide: () => Promise<boolean>) => {
    const id = Number(application);
    // From Send comments until its turn is over, the card is the agent's, as the page shows it.
    const agents = async () =>
      runs.goingOn(id) && (await services.workspace(askedTailoring(id))) !== undefined;
    const sameJob = runs.stillCurrent(id);
    return ordered(application, async (current) => {
      try {
        const kept = await deciding.inTurn(async () => !(await agents()) && decide());
        if (!kept) return false;
        if (!current()) await services.workspace(notePausedApproval(id, !sameJob()));
      } finally {
        services.changed(id);
      }
      if (current() && !runs.working(id)) await goOn(id, current);
      return true;
    });
  };
  handle(window, CHANNELS.approveCv, CvApprovalSchema, (request) =>
    decided(request.application, () => approveCv(services.files, request)),
  );
  handle(window, CHANNELS.askCvChanges, CvAskSchema, (ask) =>
    decided(ask.application, () => askCvChanges(services.files, ask)),
  );
}
