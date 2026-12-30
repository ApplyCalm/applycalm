// When a turn runs with the person's own setup, and how its agent asks them before it acts
// (ARCHITECTURE §3.3). Any other turn runs locked down.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { addRunEvent, employerRoute } from "@applycalm/core/runs";
import type { AskPerson } from "@applycalm/harness-bridge/asks";
import { Effect } from "effect";
import type { AnyScope, JobRunOptions } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import type { ToolReading } from "./own-tools.ts";
import { type HarnessId, harnessOf, type RunAgent } from "./run-agent.ts";
import { turnsWithTyped } from "./typed-turns.ts";

/**
 * Whether a turn runs locked down whatever the person's own setup says (ARCHITECTURE §3.3): a
 * search, a first or look-again turn, which has no tools of its own and opens pages the person has
 * not confirmed (Question 72), and every turn of a run off a confirmed employer site (Question 104).
 */
export const runsLocked = (scope: AnyScope, onSite: boolean): boolean =>
  "search" in scope || scope.tools === undefined || !onSite;

/**
 * Whether the route of `application` goes to the employer's site, on a card the person confirmed
 * and still holds, matched as the guard matches a page: by scheme, host and port (Question 104).
 */
export const onEmployerSite = (application: number) =>
  Effect.map(
    employerRoute(application),
    ({ address, sites }) => address !== undefined && onConfirmedSite(address, sites),
  );

/** What gives a tool more than ApplyCalm's lockdown allows, as the person chose it (§3.3). */
export interface OwnSetupChoices {
  /** Whether the person explicitly opted into "Run this AI with my own setup" for `tool`. */
  readonly ownSetup?: (tool: HarnessId) => boolean;
  /** What the person set for the providers' tools, as it is now. */
  readonly toolsNow?: () => ToolReading;
}

/** The run a turn holds, its agent and its end. */
interface Held {
  readonly run: number;
  readonly agent: RunAgent;
  readonly ended: AbortSignal;
}

interface Asking extends Pick<Runs, "ownSetups"> {
  readonly options: Pick<JobRunOptions, "workspace"> & OwnSetupChoices;
  readonly approvals: Pick<Runs["approvals"], "asking">;
}

/** What a turn's agent runs with. */
export interface OwnSetup {
  /** Whether it runs with the person's own setup, and not locked down. */
  readonly ownSetup: boolean;
  /** How it asks the person before it acts. Without it, each request gets a no. */
  readonly asks: AskPerson | undefined;
  /** What the person had set for the tools as the turn began, which its tool starts with. */
  readonly tools?: ToolReading;
}

/**
 * The setup of a turn. Read once for each run, so its badge and the mode its Codex starts in always
 * match. A locked turn runs so for everyone, so it never carries the mark and asks nothing (owner,
 * 2026-12-08, and Questions 72 and 104). A Codex with typed settings asks as the own setup does, as
 * its lockdown can carry a request. What is saved for a tool from then on counts from the next turn.
 */
export async function turnSetup(
  { options, approvals, ownSetups }: Asking,
  scope: AnyScope,
  { run, agent, ended }: Held,
): Promise<OwnSetup> {
  const { workspace, ownSetup: chosen, toolsNow } = options;
  const tools = toolsNow?.();
  const read = tools === undefined ? {} : { tools };
  const mine = tools?.for(agent.account);
  // The turn of an account removed by now ends before its tool starts.
  const tool = harnessOf(agent);
  const typed = mine?.holds() === true && mine.anyTyped(tool);
  // What the person typed for the tool can give any turn of it, a locked one too, a tool of its own.
  if (typed) ownSetups.add(run);
  const { application } = scope;
  const onSite = () => workspace(onEmployerSite(application));
  const locked = { ownSetup: false, asks: undefined, ...read };
  const ownSetup = chosen?.(tool) === true;
  if (!ownSetup && !(typed && tool === "codex")) return locked;
  if (runsLocked(scope, await onSite())) return locked;
  // Noted before anything is written, so no phone touches the tab as the agent starts.
  ownSetups.add(run);
  if (ownSetup) await workspace(addRunEvent(run, { kind: "ownSetup" }));
  // A job the person skipped as its turn worked on asks them nothing more.
  const asksOn = async () =>
    AT_WORK.includes(await workspace(statusOf(application))) && (await onSite());
  const asks = approvals.asking({ application, run, ended, onSite: asksOn });
  return { ownSetup, asks, ...read };
}

/** Whether an agent that may have the person's own tools, a shell among them, is at work. */
export interface OwnSetups {
  /** Whether such a turn works or still closes. No phone may touch the live tab beside one. */
  readonly ownSetupWorks: () => boolean;
}

export const ownSetupsOf = ({ ownSetups }: Pick<Runs, "ownSetups">): OwnSetups => ({
  ownSetupWorks: () => ownSetups.size > 0 || turnsWithTyped.works(),
});
