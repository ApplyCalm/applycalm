// What the person sent starts (ARCHITECTURE §5, step 1): a job link starts a new application and
// its first turn, a company and role start one and the search for its link, and anything else
// starts nothing.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { addedWith, type AgentChoice } from "@applycalm/core/agent-choices";
import { addApplication } from "@applycalm/core/applications";
import { addedByYes, type JobYes } from "@applycalm/core/job-yes";
import { startFromWords } from "@applycalm/core/messages";
import { addedTo } from "@applycalm/core/searches";
import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import type { StartJobResult } from "../shared/job.ts";
import { searchNumber } from "../shared/searches.ts";
import type { StartJob, ToNamed } from "../shared/shown-agent.ts";
import { sentJob } from "../shared/sent-job.ts";
import type { AddsApplication } from "./browser-profiles.ts";
import type { Asked } from "./fill-control.ts";
import { whileAllowed } from "./job-handover.ts";
import { jobTurnOf, type NextTurns, searchThenJob, turnThenFit } from "./job-next.ts";
import { choiceOf, type RunAgent } from "./run-agent.ts";
import { agentIn, choiceNamed, type StandIns, stillShown } from "./stand-in.ts";

/** What a link the person sent started (ARCHITECTURE §5). */
export type StartResult =
  | { readonly kind: "started"; readonly application: number }
  | { readonly kind: "notLink" };

/**
 * `next`, whose new applications start with `chosen` and keep it, unless their job search or the
 * person names another.
 */
export function firstTurnWith(next: NextTurns, chosen: AgentChoice): NextTurns {
  let first = true;
  return {
    ...next,
    asks: { ...next.asks, chosen },
    runTurn: (scope) => {
      const asked = first ? { ...scope, chosen } : scope;
      first = false;
      return next.runTurn(asked);
    },
  };
}

/** A new application's role, where its page named one, and the job search it starts in. */
export interface StartsAs {
  readonly roleTitle?: string | null;
  readonly search?: number | null;
  /** The agent the person sent it to in place of its search's or Settings', which it keeps. */
  readonly chosen?: AgentChoice | undefined;
  /** What the person's yes to its row in a list of jobs chose. */
  readonly yes?: JobYes | undefined;
  /** The application whose page it was saved from, whose browser profile it starts in. */
  readonly from?: number | undefined;
  /** The browser profile of the list of jobs it was chosen in, which it starts in. */
  readonly profile?: string | undefined;
  /** The phone that sent the link, whose turns start only while the person allows it. */
  readonly by?: Pick<Asked, "phone" | "allowed"> | undefined;
}

/**
 * Adds a new application, with the agent and the CV chosen for it if there are. A phone's link opens in
 * the default browser profile, as a pick at the computer is for the next there. A job chosen in a list
 * has the list's own.
 */
function addsOf(
  { adds, workspace }: NextTurns,
  { chosen, yes, by, profile }: Pick<StartsAs, "chosen" | "yes" | "by" | "profile">,
): AddsApplication {
  const own = by === undefined || profile !== undefined ? adds : undefined;
  const add = own ?? ((adding) => workspace(adding));
  return (adding, from) => {
    const withAgent = chosen === undefined ? adding : addedWith(chosen, adding);
    if (yes === undefined) return add(withAgent, from);
    return add(addedByYes(yes, withAgent), from);
  };
}

/** `adding`, which keeps the agent of its moment for the application, where `next` names one. */
const withAgent = <E>({ asks }: NextTurns, adding: Effect.Effect<number, E, SqlClient.SqlClient>) =>
  asks?.chosen === undefined ? adding : addedWith(asks.chosen, adding);

/** The link the person sent, as the tab would open it, or why it starts no run. */
export function linkToRun(sent: string): { readonly link: string } | StartResult {
  const address = addressToOpen(sent.trim());
  if (address === undefined) return { kind: "notLink" };
  return { link: address.href };
}

/**
 * Starts the run of the link the person sent: a new application for it, and its first turn, which
 * goes on after the answer. A turn that fails with an error of the app's own rises from there.
 */
export async function startJob(
  next: NextTurns,
  sent: string,
  as: StartsAs = {},
): Promise<StartResult> {
  const { roleTitle = null, search = null, from, profile, by } = as;
  const checked = linkToRun(sent);
  if (!("link" in checked)) return checked;
  const { link } = checked;
  const application = await addsOf(next, as)(
    addedTo(
      search,
      withAgent(
        next,
        addApplication({
          company: null,
          roleTitle,
          location: null,
          sourceUrl: link,
          status: "in_progress",
        }),
      ),
    ),
    profile === undefined ? from : { profile },
  );
  // A message the person sends before the turn is at work is in it.
  const turn = jobTurnOf(next, application, link);
  void turnThenFit(by ? whileAllowed(next, by) : next, { application, link, turn, ...by });
  return { kind: "started", application };
}

/**
 * Starts what the message box of a new application sent. A link starts its run. Words start an
 * application with no link, kept as its first message, and the search for the job's page.
 */
export async function startSent(
  next: NextTurns,
  sent: string,
  search: number | null = null,
  chosen?: AgentChoice,
): Promise<StartResult> {
  const job = sentJob(sent);
  if (job.kind === "link") return startJob(next, job.link, { search, chosen });
  if (job.kind !== "words") return { kind: "notLink" };
  const application = await addsOf(next, { chosen })(
    addedTo(search, withAgent(next, startFromWords(job.words))),
  );
  void searchThenJob(next, application);
  return { kind: "started", application };
}

/**
 * The starts of new applications. Each keeps the agent of its moment, so a default picked later
 * does not take what the person sent before.
 */
export function startsOf(next: NextTurns, agentOf: (picked: undefined) => RunAgent) {
  const asSent = () => firstTurnWith(next, choiceOf(agentOf(undefined)));
  return {
    start: (sent: string, as?: StartsAs) => startJob(asSent(), sent, as),
    send: (sent: string, search: number | null, chosen?: AgentChoice) =>
      startSent(asSent(), sent, search, chosen),
  };
}

interface Starts extends Pick<StandIns, "settings"> {
  /** Whether an agent a page named itself can start an application there still (stand-in.ts). */
  readonly namedStands: (to: ToNamed, search: string | null) => Promise<boolean>;
  readonly workspace: NextTurns["workspace"];
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  readonly runs: {
    readonly send: (
      sent: string,
      search: number | null,
      chosen?: AgentChoice,
    ) => Promise<StartResult>;
    readonly start: (link: string, as: StartsAs) => Promise<StartResult>;
  };
  /** Hears why one of several did not start, once others had. */
  readonly actionFailed: (error: unknown) => void;
}

/**
 * Starts each of `links` as an application of its own, in their order and all `as` the first, whose
 * browser profile the others share. Where one fails after others started, it says how many had and
 * which did not.
 */
async function startEach(
  { runs, actionFailed }: Starts,
  links: readonly string[],
  as: Pick<StartsAs, "search" | "chosen">,
): Promise<StartJobResult> {
  let first: number | undefined;
  for (const [count, link] of links.entries()) {
    try {
      const result = await runs.start(link, { ...as, from: first });
      if (result.kind !== "started") return result;
      first ??= result.application;
    } catch (error) {
      if (first === undefined) throw error;
      actionFailed(error);
      return { kind: "someStarted", count, rest: links.slice(count) };
    }
  }
  return first === undefined
    ? { kind: "notLink" }
    : { kind: "started", application: String(first) };
}

/**
 * Starts what a new application's box sent, or nothing when it would start with another AI than
 * the page showed: its job search's own by now, or Settings'. The fallback agent or one picked on
 * the page starts it only where the page named that one.
 */
export async function startShown(
  services: Starts,
  { sent, to, search }: StartJob,
): Promise<StartJobResult> {
  const named = "provider" in to ? undefined : to;
  const agent = await agentIn(services, search);
  const stands = "provider" in to ? stillShown(agent, to) : await services.namedStands(to, search);
  if (!stands) return { kind: "agentChanged" };
  const chosen = named && choiceNamed(named);
  const job = sentJob(sent);
  // All of them go to the agent just looked at, whatever the search names meanwhile.
  if (job.kind === "links")
    return startEach(services, job.links, {
      search: searchNumber(search),
      chosen: chosen ?? choiceOf(agent),
    });
  const result = await services.runs.send(sent, searchNumber(search), chosen);
  return result.kind === "started"
    ? { kind: "started", application: String(result.application) }
    : result;
}
