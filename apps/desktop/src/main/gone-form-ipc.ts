// The presses on a form whose page is gone that ask something of its application: to fill it again,
// and to ask about its site once more. form-page-ipc.ts opens its page.
import { askSiteAgain } from "@applycalm/core/site-again";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { handle } from "./ipc.ts";
import { filledAgain, type HandBackServices } from "./job-hand-back.ts";
import type { Ordered } from "./job-ipc.ts";

export function serveGoneForm(
  window: BrowserWindow,
  services: HandBackServices,
  ordered: Ordered,
): void {
  handle(window, CHANNELS.fillAgain, ApplicationIdSchema, (id, asker) =>
    // The card may show a form that a later press or a page still open has changed since.
    filledAgain(services, id, ordered, asker).finally(() => services.changed(Number(id))),
  );
  handle(window, CHANNELS.askSiteAgain, ApplicationIdSchema, async (id) => {
    const asks = await services.workspace(askSiteAgain(Number(id)));
    services.changed(Number(id));
    return asks;
  });
}
