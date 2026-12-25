// When a turn runs with the person's own setup, and how its agent asks them before it acts
// (ARCHITECTURE §3.3). Any other turn runs locked down.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { addRunEvent, employerRoute } from "@applycalm/core/runs";
import type { AskPerson } from "@applycalm/harness-bridge/asks";
import { Effect } from "effect";
import type { AnyScope, JobRunOptions } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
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
  /** Whether the person explicitly opted into "Run this AI with my own setup". */
  readonly ownSetup?: () => boolean;
  /** Whether the person typed launch arguments or variables for a provider's tool. */
  readonly anyTyped?: (provider: HarnessId) => boolean;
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

/**
 * How the agent of a turn with the person's own setup asks them, or nothing for a locked turn. Read
 * once for each run, so its badge and the mode its Codex starts in always match. A locked turn runs
 * so for everyone, so it never carries the mark (owner, 2026-12-08, and Questions 72 and 104).
 */
export async function ownSetupAsks(
  { options, approvals, ownSetups }: Asking,
  scope: AnyScope,
  { run, agent, ended }: Held,
): Promise<AskPerson | undefined> {
  const { workspace, ownSetup, anyTyped } = options;
  // What the person typed for the tool can give any turn of it, a locked one too, a tool of its own.
  if (anyTyped?.(harnessOf(agent)) === true) ownSetups.add(run);
  const { application } = scope;
  const onSite = () => workspace(onEmployerSite(application));
  if (harnessOf(agent) !== "codex" || runsLocked(scope, await onSite())) return undefined;
  if (ownSetup?.() !== true) return undefined;
  // Noted before anything is written, so no phone touches the tab as the agent starts.
  ownSetups.add(run);
  await workspace(addRunEvent(run, { kind: "ownSetup" }));
  // A job the person skipped as its turn worked on asks them nothing more.
  const asksOn = async () =>
    AT_WORK.includes(await workspace(statusOf(application))) && (await onSite());
  return approvals.asking({ application, run, ended, onSite: asksOn });
}

/** Whether an agent that may have the person's own tools, a shell among them, is at work. */
export interface OwnSetups {
  /** Whether such a turn works or still closes. No phone may touch the live tab beside one. */
  readonly ownSetupWorks: () => boolean;
}

export const ownSetupsOf = ({ ownSetups }: Pick<Runs, "ownSetups">): OwnSetups => ({
  ownSetupWorks: () => ownSetups.size > 0 || turnsWithTyped.works(),
});
