// The person's presses that give the form back to the agent: Hand back, and Fill the form again once
// its page is gone. Each starts a fill, which stops before Submit.
import { sourceUrlOf } from "@applycalm/core/applications";
import { fillAgain, handBack } from "@applycalm/core/fill";
import type { Asker } from "./asker.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";

type Services = Pick<JobServices, "runs" | "workspace" | "changed" | "holdsForm">;

/** The person's Hand back. It counts at once, and only the next fill waits for earlier messages. */
export function handedBack(
  services: Services,
  application: string,
  ordered: Ordered,
  asker: Asker,
) {
  const id = Number(application);
  return services.runs.handBack(id, () => {
    const saved = services.workspace(handBack(id)).then(() => services.changed(id));
    const next = async (current: Current) => {
      await saved;
      if (!current()) return undefined;
      return { link: await services.workspace(sourceUrlOf(id)), current };
    };
    const ready = ordered(application, next, asker);
    return Promise.all([saved, ready]).then(([, request]) => request);
  });
}

/**
 * The person's word to fill again a form whose page is gone. Its fill starts as after Hand back, so
 * it stops before Submit as every fill does. False when no fill is due, as once one may have gone.
 */
export async function filledAgain(
  services: Services,
  application: string,
  ordered: Ordered,
  asker: Asker,
): Promise<boolean> {
  const id = Number(application);
  const due = !services.holdsForm(id) && (await services.workspace(fillAgain(id)));
  // The card may show a form that a later press or a page still open has changed since.
  services.changed(id);
  if (due) await handedBack(services, application, ordered, asker);
  return due;
}
