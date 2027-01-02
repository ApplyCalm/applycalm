// "Tailor with two models" (docs/T3_FEATURES.md, row 36): keeps the press, starts the two turns one
// after the other through the waiting line. The two versions are compared in cv-versions.ts.
import { isDeepStrictEqual } from "node:util";
import { domainAt } from "@applycalm/browser-engine/guard/domain";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { CvNotFound } from "@applycalm/core/cvs";
import { NoFitProposed } from "@applycalm/core/fit";
import { NotForkable } from "@applycalm/core/forks";
import { AskChanged } from "@applycalm/core/runs";
import { NotForTwo, tailorWithTwo, twoModelsFor } from "@applycalm/core/two-models";
import { workPages } from "@applycalm/core/work-pages";
import type { TwoModelsSite } from "../shared/forks.ts";
import { recipientUsed } from "../shared/helper-recipient.ts";
import type { Agent } from "../shared/job.ts";
import type { ToolKey } from "../shared/providers.ts";
import type { TwoModelsAnswer, TwoModelsAsk } from "../shared/two-models.ts";
import { onAshby } from "./ashby-form.ts";
import { type HelperModel, recipientOf } from "./helper-targets.ts";
import { agentNamed, isTypedModel, type PickServices } from "./job-agent.ts";
import type { JobServices } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";
import { choiceOf, harnessOf, type RunAgent, shownAgent } from "./run-agent.ts";
import { storedJob } from "./stored-job.ts";

type Models = PickServices & Pick<JobServices, "offered">;
type Services = Models &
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

/** `services` with `list` in place of what the app read before, which can be nothing yet. */
const listing = (
  services: PickServices,
  key: ToolKey,
  list: readonly HelperModel[],
): PickServices => {
  const levels = new Map(list.map(({ id, efforts }) => [id, efforts]));
  return {
    ...services,
    piLevels: () => levels,
    cliListed: (model) => levels.has(model),
    cliLevels: (model) => levels.get(model),
    directModels: new Map([[key, levels]]),
  };
};

type ToolPick = Pick<Agent, "pi" | "openCode" | "cli" | "account" | "effort"> & {
  readonly model: string;
};

/** The agent of a tool with models of its own, as its list has it now. */
async function toolAgent(
  services: Models,
  { model, effort, ...source }: ToolPick,
  picked: AgentChoice | undefined,
) {
  const provider = source.pi ? "pi" : source.openCode ? "opencode" : source.cli;
  if (provider === undefined) return undefined;
  const { account } = source;
  // No list holds a model the person typed, so none is asked for it.
  const typed = isTypedModel(services, { provider, account, model });
  const list = typed ? [] : await services.offered(provider, account, model);
  const now = listing(services, account ?? provider, list);
  // A level counts for the model the application has, so the model is picked before it.
  const first = await agentNamed(now, { ...source, model }, picked);
  return first && agentNamed(now, { ...source, model, effort }, choiceOf(first));
}

/** The Codex agent the person picked, whose model its account still lists. */
async function codexAgent(
  services: Models,
  { account, model, effort, serviceTier }: Agent,
  picked: AgentChoice | undefined,
) {
  const agent = await agentNamed(services, { account, model, effort, serviceTier }, picked);
  const own = services.agentOf(picked);
  const used = harnessOf(own) === "codex" && own.account === account && own.model === model;
  if (agent === undefined || model === null || used) return agent;
  if (isTypedModel(services, { provider: "codex", account, model })) return agent;
  return (await services.offered("codex", account, model)).some(({ id }) => id === model)
    ? agent
    : undefined;
}

/**
 * The agent the dialog showed, by the rules of a pick in the message box, or undefined once it is
 * not on offer any more or its details would go to another than the person read. The one the
 * application runs with is no new pick, so it stands as it is.
 */
async function agentShown(
  services: Models,
  asked: Agent,
  picked: AgentChoice | undefined,
): Promise<RunAgent | undefined> {
  const own = services.agentOf(picked);
  if (!own.removed && isDeepStrictEqual(shownAgent(own), asked)) return own;
  const { account, model, effort, serviceTier: _, ...source } = asked;
  const tool = source.pi || source.openCode || source.cli;
  const agent =
    tool && model !== null
      ? await toolAgent(services, { ...source, account, model, effort }, picked)
      : await codexAgent(services, asked, picked);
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
  // While they have to wait, each goes in front of the line, the last one first.
  const site = domainAt((await workspace(workPages([id]))).get(id) ?? "");
  for (const start of runs.line?.full(id, site) ? [others, own] : [own, others]) start();
  return "started";
}
