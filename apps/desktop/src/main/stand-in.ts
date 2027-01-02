// The fallback agent of Settings (T3_FEATURES §3): when it stands in for an agent at its usage
// limit. It gets nothing by itself. A page names it and who gets the details, and only the person's
// press there gives it the application.
import { type AgentChoice, chooseAgent } from "@applycalm/core/agent-choices";
import { lastLimitEnd } from "@applycalm/core/limit-ends";
import { limitEnd } from "@applycalm/core/limit-waits";
import { runsOf } from "@applycalm/core/runs";
import { searchAgents } from "@applycalm/core/search-agents";
import type { LimitWindow } from "@applycalm/harness-bridge/usage-limits";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { sameFallback } from "../shared/fallback.ts";
import type { Agent, NamedAgent } from "../shared/job.ts";
import {
  type GoOnWith,
  type LimitedAgent,
  sameLimit,
  type StandIn,
  type StandInAsk,
} from "../shared/limits.ts";
import { searchNumber } from "../shared/searches.ts";
import type { Settings } from "../shared/settings.ts";
import {
  sameAgent,
  type SaveTabJob,
  type ShownAgent,
  shownAgentOf,
  startsWithAgent,
  type ToFallback,
  type ToNamed,
} from "../shared/shown-agent.ts";
import { onSameSignIn } from "./codex-sessions.ts";
import type { HeardLimits } from "./heard-limits.ts";
import type { JobRunOptions } from "./job-run.ts";
import { onSameTool } from "./known-stamps.ts";
import type { SignInAccounts } from "./limit-sign-ins.ts";
import { choiceOfShown, harnessOf, namedAgent, type RunAgent, shownAgent } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface StandIns extends Pick<JobRunOptions, "signedInSince">, Pick<HeardLimits, "heard"> {
  readonly workspace: Workspace;
  readonly settings: () => Settings;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  /** The folders of the accounts, two of which can be one. */
  readonly providers: SignInAccounts["providers"];
}

/** Whether `fallback`, which a page showed, is still the one in Settings. */
export const stillFallback = ({ settings }: Pick<StandIns, "settings">, fallback: Agent) => {
  const saved = settings().fallback;
  return saved !== undefined && sameFallback(saved, fallback);
};

export interface NewIn extends StandIns {
  /** Whether the person can pick `choice` now, as a pick in the agent menu is checked. */
  readonly offers: (choice: AgentChoice) => Promise<boolean>;
}

/** The agent a new application in `search` starts with: `picked`, the search's own, or Settings'. */
export async function agentIn(
  { workspace, agentOf }: Pick<NewIn, "workspace" | "agentOf">,
  search: string | null,
  picked?: Agent,
) {
  if (picked !== undefined) return agentOf(choiceOfShown(picked));
  const id = searchNumber(search);
  return agentOf(id === null ? undefined : (await workspace(searchAgents)).get(id));
}

/** Whether `agent`, which would run now, is the AI a page named to the person. */
export const stillShown = (agent: RunAgent, to: ShownAgent): boolean =>
  sameAgent(to, shownAgentOf(startsWithAgent(shownAgent(agent))));

/**
 * Whether the fallback agent a page named stands in still, for the same account. The limit is read
 * anew, as a page may be old, or name what it likes.
 */
async function stillStandsIn(services: NewIn, to: ToFallback, search: string | null) {
  const { fallback, instead, picked } = to;
  if (picked !== undefined && !(await services.offers(choiceOfShown(picked)))) return false;
  const now = await standInOf(services, { search, ...(picked === undefined ? {} : { picked }) });
  // Read last, as Settings can change while the search and its limit are read.
  return now !== null && stillFallback(services, fallback) && sameLimit(now.agent, instead);
}

/** The agent a page named itself, as the application keeps it. A pick beside a fallback is at its limit. */
export const choiceNamed = (to: ToNamed): AgentChoice =>
  choiceOfShown("fallback" in to ? to.fallback : to.picked);

/** Whether the agent a page named itself can start an application in `search` still. */
export const stillNamed = async (services: NewIn, to: ToNamed, search: string | null) =>
  "fallback" in to ? stillStandsIn(services, to, search) : services.offers(choiceNamed(to));

/** The agent a page named for a job it saves, as the application keeps it, if it did. */
export async function chosenFallback(
  services: NewIn,
  { search, to }: SaveTabJob,
): Promise<AgentChoice | undefined> {
  if (to === undefined) return undefined;
  if (!(await stillNamed(services, to, search))) throw new Error("The agent has changed.");
  return choiceNamed(to);
}

/** The fallback agent as a turn runs it, or nothing when its account was removed. */
function fallbackOf({ settings, agentOf }: StandIns): RunAgent | undefined {
  const saved = settings().fallback;
  if (saved === undefined) return undefined;
  const agent = agentOf(choiceOfShown(saved));
  return agent.removed ? undefined : agent;
}

/** The accounts that spend the limit of `agent`, its own first: those in the same folder are one. */
export async function spending({ providers, settings }: StandIns, agent: RunAgent) {
  const [place, provider] = [{ ...providers, settings }, harnessOf(agent)];
  return provider === "codex"
    ? await onSameSignIn(place, agent.account)
    : onSameTool(place, provider, agent.account);
}

/** Whether an agent spends the limit of `agent` too, which one of `accounts` does. */
export const spends =
  (accounts: readonly (string | null)[], agent: RunAgent) => (used: LimitedAgent) =>
    accounts.some((account) => sameLimit(used, { ...namedAgent(agent), account }));

/** Tells of another agent whether it spends the limit of `agent` too, as one on its sign-in does. */
export const sharingWith = async (services: StandIns, agent: RunAgent) =>
  spends(await spending(services, agent), agent);

/** Which runs spend the limit of `agent`, and what its accounts told of it. */
async function limitsOf(services: StandIns, agent: RunAgent) {
  const accounts = await spending(services, agent);
  const known = services
    .heard()
    .filter(({ provider, account }) => provider === harnessOf(agent) && accounts.includes(account));
  return {
    known,
    counts: spends(accounts, agent),
    // Setups of one sign-in pay together, though each tells of its limits by itself.
    paid: (since: string) => known.some(({ paidAt }) => paidAt !== undefined && paidAt > since),
  };
}

/**
 * When the last run on `agent`'s account that says how it stands ended, where that was at a limit
 * in the last `within` milliseconds, with no word of when it resets.
 */
export async function reachedUntimed(
  services: StandIns,
  agent: RunAgent,
  within: number,
): Promise<string | undefined> {
  const { workspace, signedInSince } = services;
  const { counts, paid } = await limitsOf(services, agent);
  const last = await workspace(lastLimitEnd(counts, within));
  if (!last?.atLimit || last.resetsAt !== null || paid(last.endedAt)) return undefined;
  // A try while a limit with a time stood met that same limit, and it is over once that is.
  const told = await workspace(lastLimitEnd(counts));
  const same = told?.resetsAt && Date.parse(told.resetsAt) > Date.parse(last.endedAt);
  // One that a sign-in or a payment ended since was another limit.
  if (same && !paid(told.endedAt) && (await signedInSince?.(agent, told.endedAt)) !== true)
    return undefined;
  return (await signedInSince?.(agent, last.endedAt)) === true ? undefined : last.endedAt;
}

/**
 * When the limit of `agent`'s account resets, or nothing while the app knows of none it reached. It
 * counts as reached for `margin` milliseconds after its reset too.
 */
export async function reachedUntil(
  services: StandIns,
  agent: RunAgent,
  margin = 0,
): Promise<string | undefined> {
  const { workspace, signedInSince } = services;
  const { known, counts, paid } = await limitsOf(services, agent);
  const last = await workspace(lastLimitEnd(counts));
  // Usage paid for on top goes on past a full limit, as a run that worked after it was told does.
  const worked = (since: string) => last?.atLimit === false && last.startedAt > since;
  const full = (one: LimitWindow & { readonly heardAt: string }) =>
    one.usedPercent >= 100 && !one.goesOn && !worked(one.heardAt) && !paid(one.heardAt);
  const told = known
    .flatMap((one) => one.windows)
    .filter(full)
    .map(({ resetsAt, heardAt }) => ({ resetsAt, at: heardAt }));
  // An account whose run ended at its limit can go on later, once the person pays for more.
  if (last && !paid(last.endedAt))
    told.push({ resetsAt: last.resetsAt ?? undefined, at: last.endedAt });
  const now = await workspace(Clock.currentTimeMillis);
  const standing = await Promise.all(
    told.map(async ({ resetsAt, at }) => {
      if (resetsAt === undefined || new Date(resetsAt).getTime() + margin <= now) return [];
      return (await signedInSince?.(agent, at)) === true ? [] : [resetsAt];
    }),
  );
  return standing.flat().toSorted().at(-1);
}

/** Whether `fallback` spends the limit that `used` does, so it can't stand in for it. */
const sharesLimit = async (services: StandIns, fallback: RunAgent, used: LimitedAgent) =>
  (await sharingWith(services, fallback))(used);

/** Whether the fallback agent of Settings shares the limit of the agent it would stand in for. */
export async function fallbackShares(services: StandIns): Promise<boolean> {
  const fallback = fallbackOf(services);
  const usual = namedAgent(services.agentOf(undefined));
  return fallback !== undefined && (await sharesLimit(services, fallback, usual));
}

/** The fallback agent for `used`, which reached its limit, unless it is on that limit or at its own. */
export async function standsInFor(
  services: StandIns,
  used: LimitedAgent,
): Promise<NamedAgent | undefined> {
  const fallback = fallbackOf(services);
  if (fallback === undefined) return undefined;
  if (await sharesLimit(services, fallback, used)) return undefined;
  return (await reachedUntil(services, fallback)) === undefined ? namedAgent(fallback) : undefined;
}

/** What starts a new application in `search` in place of its agent, or null while none has to. */
export async function standInOf(
  services: StandIns,
  { search, picked }: StandInAsk,
): Promise<StandIn | null> {
  if (services.settings().fallback === undefined) return null;
  const agent = await agentIn(services, search, picked);
  if (agent.removed) return null;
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
  const keeping = Effect.gen(function* () {
    const runs = yield* runsOf(id);
    if (runs.at(-1)?.id !== run || limitEnd(runs) === undefined) return false;
    if (!stillFallback(services, fallback)) return false;
    yield* chooseAgent(id, choiceOfShown(fallback));
    return true;
  });
  // One transaction, so no run starts between the reading and the pick.
  return services.workspace(
    Effect.flatMap(SqlClient.SqlClient, (sql) => sql.withTransaction(keeping)),
  );
}
