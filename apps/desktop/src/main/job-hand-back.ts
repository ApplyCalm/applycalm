// The person's presses that give the form back to the agent: Hand back, and Fill the form again once
// its page is gone. Each starts a fill, which stops before Submit.
import { sourceUrlOf } from "@applycalm/core/applications";
import { fillAgain, handBack } from "@applycalm/core/fill";
import { forkHold } from "@applycalm/core/fork-hold";
import { runsOf } from "@applycalm/core/runs";
import type { FormPress } from "../shared/sent-form.ts";
import type { HandBack, HandBackResult } from "@applycalm/core/phone-link/live-tab";
import { type Asker, checkStill } from "./asker.ts";
import { atHandBack, askAfterSend, pageAtPress } from "./after-send.ts";
import { moved, type requestOrder } from "./job-request-order.ts";
import { formGone, standingSite } from "./form-page.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";

export type HandBackServices = Pick<JobServices, "workspace" | "changed" | "formTab"> & {
  readonly runs: Pick<JobServices["runs"], "handBack">;
};

/** The question comes before the person gives up the tab or any held form. */
export async function handedBack(
  services: Pick<
    JobServices,
    "runs" | "workspace" | "formTab" | "held" | "settings" | "actionFailed" | "changed"
  >,
  input: HandBack,
  order: ReturnType<typeof requestOrder>,
  asker: Asker,
): Promise<HandBackResult> {
  const { application, choice } = typeof input === "string" ? { application: input } : input;
  const id = Number(application);
  const current = order.requested(id, asker);
  const samePage = pageAtPress(services, id);
  const press = { application: id, current, samePage };
  const { runs, held, workspace } = services;
  const sent = await held.betweenNotes(() => workspace(atHandBack(id)));
  checkStill(asker);
  if (asker.giving && !asker.holds(asker.giving.tab)) return "changed";
  // A fresh press can still give the phone's tab back while a desktop turn is waiting.
  if (asker.giving && !choice && (runs.working(id) || runs.line?.waits(id))) {
    asker.giving.release();
    return undefined;
  }
  const answer = askAfterSend({ runs, asker }, press, sent, choice);
  if (answer === "cancel") return undefined;
  if (answer === "changed" || typeof answer === "object") return answer;
  // An ordinary return drops the still-held form even when Stop follows it immediately.
  if (!current.unsent() || !samePage() || (!current() && held.open(id).length === 0)) {
    if (!choice && sent === undefined) asker.giving?.release();
    return "changed";
  }
  if (answer === "applied") {
    const { giving } = asker;
    const by = giving ? { ...asker, still: () => asker.still() && asker.holds(giving.tab) } : asker;
    const kept = await moved(services, runs.moves, { application, status: "applied" }, by);
    if (!kept) return "changed";
    if (asker.giving && asker.holds(asker.giving.tab)) asker.giving.release();
    return undefined;
  }
  asker.giving?.release();
  const afterSend = sent === undefined ? undefined : { sent, samePage };
  await runs.handBack(id, () => {
    const saved = workspace(handBack(id)).then(() => services.changed(id));
    const next = async () => {
      await saved;
      if (!current() || !current.unsent()) return undefined;
      return { link: await workspace(sourceUrlOf(id)), current, afterSend };
    };
    const ready = order.ordered(application, next, asker);
    return Promise.all([saved, ready]).then(([, request]) => request);
  });
  return undefined;
}

/**
 * The person's word to fill again a form whose page is gone. Its fill starts as after Hand back, so
 * it stops before Submit as every fill does. It fails where no fill is due, as once one may have
 * gone, and says so where another application for the job was sent since. A Stop or a move of theirs
 * that comes before its turn in the queue leaves nothing behind.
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
  if ((await standingSite(workspace, id)) === undefined) return "notConfirmed";
  // The strip over the message box names the other one, with the button that goes on past it.
  if (((await workspace(forkHold(id)))?.sent.length ?? 0) > 0) return "otherSent";
  let pressed: FormPress = "done";
  const start = async (current: Current) => {
    if (!current()) return undefined;
    if (!(await workspace(fillAgain(id)))) pressed = "failed";
    changed(id);
    if (pressed === "failed" || !current()) return undefined;
    return { link: await workspace(sourceUrlOf(id)), current };
  };
  await services.runs.handBack(id, () => ordered(application, start, asker));
  return pressed;
}
