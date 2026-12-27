// The view of an application that the Workspace draws, read from what is stored with its runs.
import { languageGoingOut } from "@applycalm/core/fit";
import { keptFormPictures } from "@applycalm/core/form-pictures";
import { limitEnd, limitLapsed } from "@applycalm/core/limit-waits";
import { limitYesOf } from "@applycalm/core/limit-yes";
import { askedNothing, sinceCard } from "@applycalm/core/page-waits";
import type { JobView } from "../shared/job.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import { listedOf } from "./applications-view.ts";
import { withAshbyMarked } from "./ashby-form.ts";
import { formShown } from "./form-page.ts";
import { tailoredView } from "./cv-approve.ts";
import { familyView } from "./family-view.ts";
import type { JobServices } from "./job-ipc.ts";
import { agentStands, lastAgent } from "./limit-stands.ts";
import { dueShown } from "./job-resume.ts";
import { pickedAgent } from "./run-agent.ts";
import { type StandIns, standsInFor } from "./stand-in.ts";
import { type StoredJob, storedJob } from "./stored-job.ts";
import { twoModelsOffer } from "./two-models.ts";

/** What the page says of the usage limit the last run ended at, and of going on at its reset. */
export async function limitShown(
  services: Pick<JobServices, "workspace" | "agentOf" | "signedInSince">,
  stored: StoredJob,
) {
  const { workspace, agentOf } = services;
  const { id } = stored.application;
  const end = limitEnd(stored.runs);
  if (end === undefined) return {};
  const yes = await workspace(limitYesOf(id));
  // One in the line is past its reset, and the person can call it off until its run begins.
  const wait = yes === undefined ? undefined : (yes.dueAt ?? end.resetsAt);
  const lapsed = await workspace(limitLapsed(id));
  const goesOn = await agentStands(services, stored, agentOf(stored.picked));
  return {
    ...(wait === undefined ? {} : { limitWait: wait }),
    ...(lapsed ? { limitLapsed: true as const } : {}),
    ...(goesOn ? { limitGoesOn: true as const } : {}),
  };
}

/** The fallback agent that can go on with `stored`, whose last run ended at the usage limit. */
export async function fallbackShown(services: StandIns, stored: StoredJob) {
  const used = lastAgent(stored);
  if (used === undefined || limitEnd(stored.runs) === undefined) return {};
  const limitFallback = await standsInFor(services, used);
  if (limitFallback === undefined) return {};
  // Some agents can't look for the page of a job named in words.
  if (linkOnly(limitFallback) && stored.application.sourceUrl === null) return {};
  return { limitFallback };
}

/** What the Workspace shows of the application `id`. */
export async function jobView(services: JobServices, id: number): Promise<JobView> {
  const { runs, workspace, files, held } = services;
  // Read between the held notes' writes, so its notes agree with the forms open and waiting.
  const { stored, heldOpen, heldWaiting } = await held.betweenNotes(async () => {
    const read = await workspace(storedJob(id));
    return { stored: read, heldOpen: held.open(id), heldWaiting: held.waiting(id) };
  });
  const asked = runs.waitingApprovals(id);
  // Read before `goingOn` below, as it forgets an entry the application left since.
  const place = await runs.line?.placeOf(id);
  const agent = pickedAgent(services.agentOf(stored.picked));
  // A job an earlier build recorded keeps no language, and only the fit card shows one.
  const kept = stored.application.language;
  const derives = kept === null && stored.fit !== null;
  const family = await workspace(familyView(id, (one) => runs.goingOn(one) || runs.working(one)));
  const twoModels = await twoModelsOffer(services, id);
  return {
    application: listedOf(stored.application),
    appliedAt: stored.appliedAt,
    runs: stored.runs.map(({ id: run, state, startedAt, endedAt, events, hidden }) => ({
      id: run,
      state,
      startedAt,
      endedAt,
      events: withAshbyMarked(services.playbooks, events),
      ...(hidden === undefined ? {} : { hidden }),
    })),
    helpers: stored.helpers,
    ...(asked.length === 0 ? {} : { approvals: asked }),
    fit: stored.fit,
    language: derives ? await workspace(languageGoingOut(files.folder, id)) : kept,
    cvs: stored.cvs,
    tailored: await tailoredView(files, id, sinceCard(stored.runs)),
    ...(family === undefined ? {} : { family }),
    ...(twoModels === undefined ? {} : { twoModels }),
    ...runs.activity(id),
    ...dueShown(stored, runs.touched(id), place),
    ...(askedNothing(stored.runs) ? { askedNothing: true as const } : {}),
    goingOn: runs.goingOn(id),
    ...(stored.needs === undefined ? {} : { needs: stored.needs }),
    ...(await limitShown(services, stored)),
    ...(await fallbackShown(services, stored)),
    messages: stored.messages,
    ...(stored.clears.length === 0 ? {} : { clears: stored.clears }),
    canClear: stored.canClear,
    ...(stored.answerFiles.length === 0 ? {} : { answerFiles: stored.answerFiles }),
    takesPictures: stored.takesPictures,
    ...(await formShown(workspace, id, stored.runs, services.formTab(id))),
    formPictures: await keptFormPictures(files.folder, id),
    heldOpen,
    heldWaiting,
    agent,
    ...(stored.stepMode === undefined ? {} : { stepMode: stored.stepMode }),
    ...(stored.suggestedAt === undefined ? {} : { suggestedAt: stored.suggestedAt }),
    ...(stored.suggestedOutside === true ? { suggestedOutside: true } : {}),
  };
}
