// The presses on a form whose page is gone that ask something of its application: to fill it again,
// to ask about its site once more, and to say that one sent did not arrive. form-page-ipc.ts opens
// its page.
import { HandBack } from "@applycalm/core/phone-link/live-tab";
import { noteNotArrived } from "@applycalm/core/sent-forms";
import { askSiteAgain } from "@applycalm/core/site-again";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { AskAgainSchema, FORM_CHANNELS, type FormWay } from "../shared/form-asks.ts";
import { ApplicationIdSchema, type SiteAnswer } from "../shared/job.ts";
import type { FormPress } from "../shared/sent-form.ts";
import type { Asker } from "./asker.ts";
import { handle } from "./ipc.ts";
import { filledAgain, handedBack, type HandBackServices } from "./job-hand-back.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { requestOrder } from "./job-request-order.ts";

export interface GoneFormServices extends HandBackServices {
  /** Opens the form's page, as its button does. */
  readonly openForm: (application: number) => Promise<FormPress>;
}

/** The press on each application's form that found the site taken back, until the yes comes. */
const pressedFirst = new Map<string, FormWay>();

/**
 * After the person's answer about a site, goes on with the press that found it taken back, once they
 * said yes to it again, under the checks of that press. With none before, the yes alone was asked
 * for.
 */
export async function afterSiteAnswer(
  services: GoneFormServices,
  { application, confirmed }: Pick<SiteAnswer, "application" | "confirmed">,
  ordered: Ordered,
  asker: Asker,
): Promise<void> {
  const way = pressedFirst.get(application);
  pressedFirst.delete(application);
  if (!confirmed) return;
  if (way === "openForm") await services.openForm(Number(application));
  if (way === "fillAgain") await filledAgain(services, application, ordered, asker);
}

export function serveFormActions(
  window: BrowserWindow,
  services: JobServices,
  order: ReturnType<typeof requestOrder>,
): void {
  const { ordered } = order;
  handle(window, CHANNELS.handBack, HandBack, (input, asker) =>
    handedBack(services, input, order, asker).catch(asker.failed(services.actionFailed)),
  );
  handle(window, CHANNELS.fillAgain, ApplicationIdSchema, (id, asker) =>
    // The card may show a form that a later press or a page still open has changed since.
    filledAgain(services, id, ordered, asker).finally(() => services.changed(Number(id))),
  );
  handle(window, FORM_CHANNELS.askSiteAgain, AskAgainSchema, async ({ application, way }) => {
    const asked = await services.workspace(askSiteAgain(Number(application)));
    if (asked === "asked" && way !== undefined) pressedFirst.set(application, way);
    services.changed(Number(application));
    return asked;
  });
  handle(window, FORM_CHANNELS.notArrived, ApplicationIdSchema, async (id) => {
    await services.workspace(noteNotArrived(Number(id)));
    services.changed(Number(id));
  });
}
