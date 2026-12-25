import type { BrowserWindow } from "electron";
import { FORK_CHANNELS, GoOnPastSchema } from "../shared/forks.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { forkSteps } from "./fork-steps.ts";
import { handle } from "./ipc.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";

/**
 * Serves forks. `goOn` starts the turn that the person's yes to the notice makes due. A step that
 * fails is told to the page, which says so beside the button pressed.
 */
export function serveForks(
  window: BrowserWindow,
  services: JobServices,
  ordered: Ordered,
  goOn: (id: number, current: Current) => void,
): void {
  const steps = forkSteps(services, goOn);
  handle(window, FORK_CHANNELS.forkApplication, ApplicationIdSchema, steps.fork);
  handle(window, FORK_CHANNELS.goOnPast, GoOnPastSchema, (ask) =>
    ordered(ask.application, (current) => steps.goOnPast(ask, current)),
  );
  handle(window, FORK_CHANNELS.chooseAnotherCv, ApplicationIdSchema, (id) =>
    ordered(id, () => steps.chooseAnother(id)),
  );
  handle(window, FORK_CHANNELS.bringCvBack, ApplicationIdSchema, steps.bringBack);
  handle(window, FORK_CHANNELS.keepOwnCv, ApplicationIdSchema, (id) =>
    ordered(id, (current) => steps.keepOwn(id, current)),
  );
}
