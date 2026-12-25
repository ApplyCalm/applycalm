import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { TWO_MODEL_CHANNELS, TwoModelsAskSchema } from "../shared/two-models.ts";
import { handle } from "./ipc.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import { cvPair, type GoOn, tailorTwo } from "./two-models.ts";

/** Serves the two calls. `goOn` starts the turn an application is due. */
export function serveTwoModels(
  window: BrowserWindow,
  services: JobServices,
  ordered: Ordered,
  goOn: GoOn,
): void {
  handle(window, TWO_MODEL_CHANNELS.tailorWithTwo, TwoModelsAskSchema, (ask) =>
    ordered(ask.application, (current) => tailorTwo(services, ask, current, goOn)),
  );
  handle(window, TWO_MODEL_CHANNELS.compareCvs, ApplicationIdSchema, (id) =>
    cvPair(services, Number(id)),
  );
}
