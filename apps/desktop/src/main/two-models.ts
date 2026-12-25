// "Tailor with two models" (docs/T3_FEATURES.md, row 36): keeps the press, starts the two turns one
// after the other through the waiting line, and reads the two versions for the page to compare.
import { type AgentChoice } from "@applycalm/core/agent-choices";
import { type CvVersion as MadeVersion, twoVersions } from "@applycalm/core/compare-cvs";
import { CvNotFound } from "@applycalm/core/cvs";
import { NoFitProposed } from "@applycalm/core/fit";
import { NotForkable } from "@applycalm/core/forks";
import { AskChanged } from "@applycalm/core/runs";
import { NotForTwo, tailorWithTwo, twoModelsFor } from "@applycalm/core/two-models";
import type { TwoModelsSite } from "../shared/forks.ts";
import { recipientUsed } from "../shared/helper-recipient.ts";
import type { Agent } from "../shared/job.ts";
import type { CvPair, CvVersion, TwoModelsAnswer, TwoModelsAsk } from "../shared/two-models.ts";
import { onAshby } from "./ashby-form.ts";
import { waitingCard } from "./cv-approval.ts";
import { familyView } from "./family-view.ts";
import { recipientOf } from "./helper-targets.ts";
import { agentNamed, type PickServices } from "./job-agent.ts";
import type { JobServices } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";
import { choiceOf, type RunAgent } from "./run-agent.ts";
import { storedJob } from "./stored-job.ts";

type Services = PickServices &
  Pick<JobServices, "changed" | "copies"> & {
    readonly files: Pick<JobServices["files"], "folder" | "messages">;
    readonly runs: Pick<JobServices["runs"], "goingOn" | "working" | "stillCurrent"> & {
      readonly line?: Pick<NonNullable<JobServices["runs"]["line"]>, "full"> | undefined;
    };
  };
export type GoOn = (id: number, current: Current) => void;

/** What the CV card of `id` offers, with the form its press would confirm for the copy. */
export async function twoModelsOffer(
  { workspace, playbooks }: Pick<JobServices, "workspace" | "playbooks">,
  id: number,
): Promise<{ readonly site: TwoModelsSite | null } | undefined> {
  const offer = await workspace(twoModelsFor(id));
  if (!offer?.site) return offer;
  const { site } = offer;
  return { site: onAshby(playbooks, site.address) ? { ...site, ashby: true } : site };
}

/**
 * The agent the dialog showed, by the rules of a pick in the message box, or undefined once it is
 * not on offer any more or its details would go to another than the person read.
 */
async function agentShown(
  services: PickServices,
  { account, model, effort, serviceTier, ...source }: Agent,
  picked: AgentChoice | undefined,
): Promise<RunAgent | undefined> {
  let agent: RunAgent | undefined;
  if (source.pi || source.openCode || source.cli) {
    // A level counts for the model the application has, so the model is picked before it.
    const first = await agentNamed(services, { ...source, model }, picked);
    agent = first && (await agentNamed(services, { ...source, model, effort }, choiceOf(first)));
  } else agent = await agentNamed(services, { account, model, effort, serviceTier }, picked);
  const to = recipientUsed({ ...source, account, model });
  return agent && recipientOf(agent) === to ? agent : undefined;
}

/** What the page showed no longer holds, as after a press elsewhere, so the person looks again. */
const overtaken = (error: unknown) =>
  [NoFitProposed, NotForTwo, NotForkable, AskChanged, CvNotFound].some(
    (kind) => error instanceof kind,
  );

/** Keeps the person's choice for two versions, and starts the turn of each. */
export async function tailorTwo(
  services: Services,
  ask: TwoModelsAsk,
  current: Current,
  goOn: GoOn,
): Promise<TwoModelsAnswer> {
  const { workspace, changed, copies, files, runs } = services;
  const id = Number(ask.application);
  const { picked } = await workspace(storedJob(id));
  const first = await agentShown(services, ask.first, picked);
  const second = await agentShown(services, ask.second, picked);
  if (first === undefined || second === undefined || !current()) return "changed";
  const given = {
    cv: Number(ask.cv),
    language: ask.language,
    site: ask.site,
    first: choiceOf(first),
    second: choiceOf(second),
  };
  let made: number;
  try {
    made = await copies(tailorWithTwo(files.folder, id, given), id);
  } catch (error) {
    if (!overtaken(error)) throw error;
    changed(id);
    return "changed";
  }
  changed(id);
  changed(made);
  const [own, others] = [
    () => {
      // The turn that proposed the CV goes on to tailoring as it ends.
      if (!runs.working(id)) goOn(id, current);
    },
    () => goOn(made, runs.stillCurrent(made)),
  ];
  // While another application is at work, each goes in front of the line, the last one first.
  for (const start of runs.line?.full(id) ? [others, own] : [own, others]) start();
  return "started";
}

async function versionOf(
  { workspace, files }: Services,
  { member, cv, agent }: MadeVersion,
): Promise<CvVersion | undefined> {
  const card = await workspace(waitingCard(cv.cv, cv.patches, files.messages));
  if (card === null) return undefined;
  const { revision: _, ...shown } = card;
  return { id: String(member.id), name: member.name ?? member.role, agent, card: shown };
}

/** The two versions to compare from application `id`, or null while there are no two. */
export async function cvPair(services: Services, id: number): Promise<CvPair> {
  const { workspace, runs } = services;
  const found = await workspace(twoVersions(id));
  if (found === undefined || found.first.made === "due" || found.fork.made === "due") return null;
  const first = await versionOf(services, found.first.made);
  const fork = await versionOf(services, found.fork.made);
  if (first === undefined || fork === undefined) return null;
  const busy = (one: number) => runs.goingOn(one) || runs.working(one);
  const refused = (await workspace(familyView(found.fork.id, busy)))?.bringBack?.refused;
  return { first, fork, ...(refused === undefined ? {} : { refused }) };
}
