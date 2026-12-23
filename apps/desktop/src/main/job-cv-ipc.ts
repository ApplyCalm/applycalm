// The IPC handlers of the CV changes card: Approve CV, Send comments and the switches moved after
// it. Each parses what the page sends before it is used (rule 26).
import { askedTailoring, keepSwitches } from "@applycalm/core/tailor-ask";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { CvAskSchema, CvSwitchesSchema } from "../shared/cv-ask.ts";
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
  goOn: (id: number, current: Current) => void,
): void {
  const { runs } = services;
  const deciding = oneAtATime();
  // From Send comments until its turn is over, the card is the agent's, as the page shows it.
  const agents = async (id: number) =>
    (runs.goingOn(id) || runs.working(id)) &&
    (await services.workspace(askedTailoring(id))) !== undefined;
  // After a failed save the page reads the card again, which drops a change that no longer fits.
  // What the person decided starts the turn it makes due. Decisions go one at a time, so a second
  // approval finds the first kept and writes no file over its CV.
  const decided = (application: string, decide: () => Promise<boolean>) => {
    const id = Number(application);
    const sameJob = runs.stillCurrent(id);
    return ordered(application, async (current) => {
      try {
        const kept = await deciding.inTurn(async () => !(await agents(id)) && decide());
        if (!kept) return false;
        if (!current()) await services.workspace(notePausedApproval(id, !sameJob()));
      } finally {
        services.changed(id);
      }
      if (current() && !runs.working(id)) goOn(id, current);
      return true;
    });
  };
  handle(window, CHANNELS.approveCv, CvApprovalSchema, (request) =>
    decided(request.application, () => approveCv(services.files, request)),
  );
  handle(window, CHANNELS.askCvChanges, CvAskSchema, (ask) =>
    decided(ask.application, () => askCvChanges(services.files, ask)),
  );
  // It asks for no turn, so it is no request on the application, which would take Continue away. A
  // turn at work read the switches as it started, so one moved since is for the next try.
  handle(window, CHANNELS.keepCvSwitches, CvSwitchesSchema, ({ application, dropped }) =>
    services.workspace(keepSwitches(Number(application), dropped)).catch(services.actionFailed),
  );
}
