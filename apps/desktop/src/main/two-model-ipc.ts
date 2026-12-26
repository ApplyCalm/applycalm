import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { KeepCvAskSchema, TWO_MODEL_CHANNELS, TwoModelsAskSchema } from "../shared/two-models.ts";
import { cvPair, keepCv } from "./cv-versions.ts";
import { handle } from "./ipc.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { OfferedModels } from "./offered-models.ts";
import { type GoOn, tailorTwo } from "./two-models.ts";

/** What the start with two models checks its picks by. */
export interface OffersModels {
  readonly offered: OfferedModels;
}

/** Serves the three calls. `goOn` starts the turn an application is due. */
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
  handle(window, TWO_MODEL_CHANNELS.keepCv, KeepCvAskSchema, (ask) => keepCv(services, ask));
}
