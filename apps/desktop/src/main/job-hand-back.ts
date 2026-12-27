// The person's presses that give the form back to the agent: Hand back, and Fill the form again once
// its page is gone. Each starts a fill, which stops before Submit.
import { sourceUrlOf } from "@applycalm/core/applications";
import { fillAgain, handBack } from "@applycalm/core/fill";
import { runsOf } from "@applycalm/core/runs";
import type { FormPress } from "../shared/sent-form.ts";
import type { Asker } from "./asker.ts";
import { formGone, siteStands } from "./form-page.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";

export type HandBackServices = Pick<JobServices, "workspace" | "changed" | "formTab"> & {
  readonly runs: Pick<JobServices["runs"], "handBack">;
};

/** The person's Hand back. It counts at once, and only the next fill waits for earlier messages. */
export function handedBack(
  services: HandBackServices,
  application: string,
  ordered: Ordered,
  asker: Asker,
) {
  const id = Number(application);
  // Asked at the press, as the turn it starts takes a tab.
  const pageGone = services.formTab(id)?.held !== true;
  return services.runs.handBack(id, () => {
    const saved = services.workspace(handBack(id, pageGone)).then(() => services.changed(id));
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
 * it stops before Submit as every fill does. It fails where no fill is due, as once one may have
 * gone. A Stop or a move of theirs that comes before its turn in the queue leaves nothing behind.
 */
export async function filledAgain(
  services: HandBackServices,
  application: string,
  ordered: Ordered,
  asker: Asker,
): Promise<FormPress> {
  const id = Number(application);
  const { workspace, changed } = services;
  const held = services.formTab(id)?.held === true;
  if (!formGone(await workspace(runsOf(id)), held)) return "failed";
  // The agent could open nothing there, so no turn starts for it.
  if (!(await siteStands(workspace, id))) return "notConfirmed";
  let pressed: FormPress = "done";
  const start = async (current: Current) => {
    if (!current()) return undefined;
    if (!(await workspace(fillAgain(id, !held)))) pressed = "failed";
    changed(id);
    if (pressed === "failed" || !current()) return undefined;
    return { link: await workspace(sourceUrlOf(id)), current };
  };
  await services.runs.handBack(id, () => ordered(application, start, asker));
  return pressed;
}
