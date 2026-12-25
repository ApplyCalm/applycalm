// The fallback agent of Settings (T3_FEATURES §8): when it stands in for an agent at its usage
// limit. It gets nothing by itself. A page names it and who gets the details, and only the person's
// press there gives it the application.
import { type AgentChoice, chooseAgent } from "@applycalm/core/agent-choices";
import { limitEnds } from "@applycalm/core/limit-ends";
import { limitEnd } from "@applycalm/core/limit-waits";
import { runsOf } from "@applycalm/core/runs";
import { searchAgents } from "@applycalm/core/search-agents";
import { Clock } from "effect";
import { sameFallback } from "../shared/fallback.ts";
import type { Agent, NamedAgent } from "../shared/job.ts";
import { type GoOnWith, type LimitedAgent, sameLimit, type StandIn } from "../shared/limits.ts";
import { searchNumber } from "../shared/searches.ts";
import type { Settings } from "../shared/settings.ts";
import type { ToFallback } from "../shared/shown-agent.ts";
import type { HeardLimits } from "./heard-limits.ts";
import type { JobRunOptions } from "./job-run.ts";
import { harnessOf, namedAgent, type RunAgent } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface StandIns extends Pick<JobRunOptions, "signedInSince">, Pick<HeardLimits, "heard"> {
  readonly workspace: Workspace;
  readonly settings: () => Settings;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
}

/** The fallback agent as an application keeps its pick. */
export function choiceOfFallback({ pi, openCode, cli, model, ...rest }: Agent): AgentChoice {
  if (model === null || !(pi || openCode || cli)) return { ...rest, model };
  const tool = { ...rest, model: null };
  if (pi) return { ...tool, piModel: model };
  return openCode ? { ...tool, openCodeModel: model } : { ...tool, cliModel: model };
}

/** Whether `fallback`, which a page showed, is still the one in Settings. */
export const stillFallback = ({ settings }: Pick<StandIns, "settings">, fallback: Agent) => {
  const saved = settings().fallback;
  return saved !== undefined && sameFallback(saved, fallback);
};

/** The fallback agent a page showed for a job it saves, as the application keeps it, if it did. */
export function chosenFallback(
  services: Pick<StandIns, "settings">,
  to: ToFallback | null,
): AgentChoice | undefined {
  if (to === null) return undefined;
  if (!stillFallback(services, to.fallback)) throw new Error("The fallback agent has changed.");
  return choiceOfFallback(to.fallback);
}

/** The fallback agent as a turn runs it, or nothing when its Codex account was removed. */
function fallbackOf({ settings, agentOf }: StandIns): RunAgent | undefined {
  const saved = settings().fallback;
  if (saved === undefined) return undefined;
  const agent = agentOf(choiceOfFallback(saved));
  // A removed account would run as the person's own Codex, which they did not pick here.
  return agent.account === saved.account ? agent : undefined;
}

/** When the limit of `agent`'s account resets, or nothing while the app knows of none it reached. */
async function reachedUntil(services: StandIns, agent: RunAgent): Promise<string | undefined> {
  const { workspace, heard, signedInSince } = services;
  const now = await workspace(Clock.currentTimeMillis);
  const ahead = (at: string | null | undefined): at is string =>
    typeof at === "string" && new Date(at).getTime() > now;
  const told = heard()
    .filter(({ provider, account }) => provider === harnessOf(agent) && account === agent.account)
    .flatMap(({ windows }) => windows)
    .flatMap(({ usedPercent, resetsAt }) =>
      usedPercent >= 100 && ahead(resetsAt) ? [resetsAt] : [],
    );
  const last = (await workspace(limitEnds)).find(({ used }) => sameLimit(used, namedAgent(agent)));
  if (ahead(last?.resetsAt) && (await signedInSince?.(agent, last.endedAt)) !== true)
    told.push(last.resetsAt);
  return told.toSorted().at(-1);
}

/** The fallback agent for `used`, which reached its limit, unless it is on that limit or at its own. */
export async function standsInFor(
  services: StandIns,
  used: LimitedAgent,
): Promise<NamedAgent | undefined> {
  const fallback = fallbackOf(services);
  if (fallback === undefined || sameLimit(used, namedAgent(fallback))) return undefined;
  return (await reachedUntil(services, fallback)) === undefined ? namedAgent(fallback) : undefined;
}

/** What starts a new application in `search` in place of its agent, or null while none has to. */
export async function standInOf(
  services: StandIns,
  search: string | null,
): Promise<StandIn | null> {
  if (services.settings().fallback === undefined) return null;
  const id = searchNumber(search);
  const own = id === null ? undefined : (await services.workspace(searchAgents)).get(id);
  const agent = services.agentOf(own);
  const resetsAt = await reachedUntil(services, agent);
  if (resetsAt === undefined) return null;
  const fallback = await standsInFor(services, namedAgent(agent));
  return fallback === undefined ? null : { agent: namedAgent(agent), fallback, resetsAt };
}

/**
 * Makes the fallback agent the application's own, by the person's press on the end of `run` at a
 * limit. It keeps nothing once Settings names another, or a later run began.
 */
export async function goOnWith(
  services: Pick<StandIns, "workspace" | "settings">,
  { application, run, fallback }: GoOnWith,
): Promise<boolean> {
  const id = Number(application);
  const runs = await services.workspace(runsOf(id));
  if (runs.at(-1)?.id !== run || limitEnd(runs) === undefined) return false;
  if (!stillFallback(services, fallback)) return false;
  await services.workspace(chooseAgent(id, choiceOfFallback(fallback)));
  return true;
}
