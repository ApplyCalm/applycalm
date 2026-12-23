// The helpers one run asks, or the person asks beside it (ARCHITECTURE §3.7): which agent each may
// run on, the person's yes before a provider first gets anything, and the stops.
import { agreedTo, agreeTo, declineHelper } from "@applycalm/core/helper-asks";
import type { NewHelperRun } from "@applycalm/core/helper-events";
import {
  agentOf,
  buildHandoverBrief,
  failHelperRun,
  HelperLimitReached,
  HelperNotFound,
  HelpersBusy,
  helperRunStatus,
  NestedHelperRefused,
  saveHandoverBrief,
  startHelperRun,
  stopHelperRun,
} from "@applycalm/core/helpers";
import { RunEnded, RunNotFound, runsOf } from "@applycalm/core/runs";
import { neverRan } from "@applycalm/core/workers";
import type {
  DelegateInput,
  DelegateReply,
  HelperRunner,
  HelperStatusReply,
} from "@applycalm/harness-bridge/tools/helpers";
import { recipientUsed } from "../shared/helper-recipient.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { type HelperSessions, runHelperSession } from "./helper-session.ts";
import { type AskedTarget, type Recipient, recipientOf, type Refused } from "./helper-targets.ts";
import { harnessOf, namedAgent, type RunAgent } from "./run-agent.ts";

/** What the agent that asked hears of a helper the person stopped, in place of its answer. */
const STOPPED_BY_PERSON =
  "The person stopped this helper, so it has no answer. Go on without it, and don't start it again.";

/** What it hears once the person kept a provider from the application's details. */
const SAID_NO =
  "The person said no to this helper's provider, so it did not start. Go on without it, and don't ask for that provider again in this turn.";

/**
 * How long a question about a helper waits for the person's answer. An agent with nothing else to
 * do asks at once, and its turn would be over before they could read who gets the details.
 */
const PATIENCE_MS = 30_000;

export interface HelperRunnerOptions extends HelperSessions {
  /** The agent of the turn that asks, which a helper runs on when it names no other. */
  readonly agent: RunAgent;
  /** The agent a helper runs on when its agent names `asked`, or why it may not. */
  readonly target: (asked: AskedTarget) => Promise<RunAgent | Refused>;
  readonly application: number;
  /** The run that asks, or the last one when the person does. */
  readonly parentRun: number;
  readonly ended: AbortSignal;
  /** Set where the person asks, who agreed to the provider as they sent. */
  readonly by?: "person";
  /** Overrides `PATIENCE_MS`. */
  readonly patienceMs?: number;
}

/** A `HelperRunner` with an awaited `stop()` hook that interrupts and drains all child sessions. */
export interface ManagedHelperRunner extends HelperRunner {
  readonly stop: () => Promise<void>;
  /**
   * The person's Stop on one helper of this run. One that is over, or of another run, stays. It
   * fails when the app could not save it, though the helper ended.
   */
  readonly stopOne: (taskId: number) => Promise<void>;
  /**
   * The person's yes or no to who gets the details through helper `taskId`. It counts for each
   * helper that waits for the same one, and changes none that waits no more.
   */
  readonly answer: (taskId: number, allow: boolean) => Promise<void>;
}

/** What a helper is asked, and who does it. */
interface Work {
  readonly task: string;
  readonly agent: RunAgent;
  /** Whom a yes of the person must name, or undefined where the helper tells its asker's own. */
  readonly recipient: Recipient | undefined;
}

/** A helper that waits for the person's yes to `to`. */
interface Asking {
  readonly to: string;
  readonly work: Work;
  readonly answered: PromiseWithResolvers<void>;
}

/** The helpers of one runner. */
interface Helpers {
  readonly options: HelperRunnerOptions;
  readonly live: Map<number, { person: AbortController; session: Promise<void> }>;
  readonly asking: Map<number, Asking>;
  /** Who the person kept from the application's details, for as long as this runner's turn. */
  readonly saidNo: Set<string>;
  /** Keeps a start that may ask, and an answer, from coming between each other's steps. */
  readonly deciding: OneAtATime;
  /** The starts whose helper may be kept, and so on the page, before `live` or `asking` holds it. */
  readonly starting: Set<Promise<unknown>>;
  /** The helpers the person stopped before `live` held them, which start no work. */
  readonly stoppedEarly: Set<number>;
  readonly closing: AbortController;
}

/** Why a helper starts not at all while the application has as many as it may. */
export const NO_PLACE =
  "Too many helpers of this application are at work. Wait for one to finish, then ask again.";

function startFailureMessage(error: unknown): string | undefined {
  if (error instanceof HelpersBusy) return NO_PLACE;
  if (error instanceof HelperLimitReached) {
    return `This run already reached the limit of ${error.limit} helper tasks.`;
  }
  if (error instanceof NestedHelperRefused) {
    return "Helper runs cannot start nested helper tasks.";
  }
  if (error instanceof RunEnded || error instanceof RunNotFound) {
    return "The parent run has already ended.";
  }
  return undefined;
}

/** Keeps a new helper's run, or answers why it may not start. `asks` says whom it waits to tell. */
async function keepStart(
  { workspace, parentRun, by }: HelperRunnerOptions,
  { task, agent }: Work,
  asks: Pick<NewHelperRun, "asks" | "sends">,
): Promise<{ readonly childId: number } | Refused> {
  const asked = by === undefined ? asks : { by, agreed: recipientOf(agent) };
  const named = {
    harness: harnessOf(agent),
    modelLabel: agent.model ?? undefined,
    agent: namedAgent(agent),
  };
  try {
    const { id } = await workspace(startHelperRun(parentRun, { ...named, ...asked, task }));
    return { childId: id };
  } catch (error) {
    const refused = startFailureMessage(error);
    if (refused !== undefined) return { refused };
    throw error;
  }
}

/** Keeps what the helper is given, read as it starts. */
async function giveBrief({ workspace, application }: HelperRunnerOptions, childId: number) {
  try {
    const brief = await workspace(buildHandoverBrief(application));
    await workspace(saveHandoverBrief(childId, brief));
    return brief;
  } catch (error) {
    await workspace(failHelperRun(childId, "noAnswer")).catch(() => undefined);
    throw error;
  }
}

/** Starts the work of the kept helper `childId`, which may tell its provider. */
async function launch(helpers: Helpers, childId: number, work: Work): Promise<void> {
  const { task, agent, recipient } = work;
  const { options, live, stoppedEarly, closing } = helpers;
  const brief = await giveBrief(options, childId);
  const person = new AbortController();
  if (stoppedEarly.has(childId)) person.abort();
  const signals = { byPerson: person.signal, closing: closing.signal };
  const given = { childId, brief, task, agent, to: recipient?.to };
  const session = runHelperSession({ options, ...signals, ...given });
  live.set(childId, { person, session });
  void session.then(() => live.delete(childId));
}

/**
 * Whether `to` got this application as the agent of an earlier turn, which the person picked with
 * the same notice as a helper's. A turn whose AI never ran gave nothing, and one of Codex keeps no
 * place it sent to, so neither counts.
 */
async function toldBefore({ workspace, application }: HelperRunnerOptions, to: string) {
  const ran = (await workspace(runsOf(application))).filter(({ events }) => !neverRan(events));
  const used = ran.map(({ events }) => agentOf(events));
  return used.some((one) => one !== null && recipientUsed(one) === to);
}

/** Whether a helper on `agent` tells another than its asker's agent does, or the person named. */
const tellsAnother = ({ by, agent: own }: HelperRunnerOptions, agent: RunAgent) =>
  by === undefined && recipientOf(agent) !== recipientOf(own);

/** Counts `begun` among the starts under way, so a Stop waits for the helper it makes. */
async function counted<T>({ starting }: Helpers, begun: Promise<T>): Promise<T> {
  starting.add(begun);
  try {
    return await begun;
  } finally {
    starting.delete(begun);
  }
}

/** Keeps a helper that tells `recipient`, by what the person has answered so far. */
async function keepAsked({ options, saidNo, asking }: Helpers, work: Work, recipient: Recipient) {
  const { to, place } = recipient;
  if (saidNo.has(to)) return { refused: SAID_NO };
  const agreed = await options.workspace(agreedTo(options.application));
  if (agreed.includes(to) || (await toldBefore(options, to)))
    return { ...(await keepStart(options, work, {})), asks: false };
  const moved = agreed.some((one) => one.startsWith(`${recipientOf(work.agent)}@`));
  const sends = place === undefined ? undefined : { place, ...(moved && { moved }) };
  const kept = await keepStart(options, work, { asks: to, sends });
  if ("childId" in kept) asking.set(kept.childId, { to, work, answered: Promise.withResolvers() });
  return { ...kept, asks: true };
}

async function start(helpers: Helpers, work: Work): Promise<DelegateReply> {
  const { options, deciding } = helpers;
  const { recipient } = work;
  const kept =
    recipient === undefined
      ? { ...(await keepStart(options, work, {})), asks: false }
      : await deciding.inTurn(() => keepAsked(helpers, work, recipient));
  if ("refused" in kept) return { ok: false, message: kept.refused };
  const taskId = kept.childId;
  if (kept.asks) return { ok: true, taskId, status: "waitingForPerson" };
  await launch(helpers, taskId, work);
  return { ok: true, taskId, status: "working" };
}

const notReady = (harness: string): DelegateReply => ({
  ok: false,
  message: `${harness} is not ready on this computer now. Go on without it, or leave harness out to use your own.`,
});

const TURN_OVER: DelegateReply = { ok: false, message: "The parent run has already stopped." };

async function delegate(helpers: Helpers, input: DelegateInput): Promise<DelegateReply> {
  const { options, closing } = helpers;
  if (closing.signal.aborted) return TURN_OVER;
  const named = input.harness ?? input.model ?? input.effort;
  const agent = named === undefined ? options.agent : await options.target(input);
  // The turn may end while the app reads what a provider offers.
  if (closing.signal.aborted) return TURN_OVER;
  if ("refused" in agent) return { ok: false, message: agent.refused };
  let recipient: Recipient | undefined;
  if (tellsAnother(options, agent)) {
    try {
      recipient = await options.providers.recipient(agent, closing.signal);
    } catch {
      // Codex's own error can quote the person's settings, so the agent hears only this.
      return closing.signal.aborted ? TURN_OVER : notReady(harnessOf(agent));
    }
    if (closing.signal.aborted) return TURN_OVER;
  }
  return counted(helpers, start(helpers, { task: input.task, agent, recipient }));
}

/** Takes helper `taskId` out of those that wait, and wakes a question about it. */
function answered({ asking }: Helpers, taskId: number): Asking | undefined {
  const asked = asking.get(taskId);
  asking.delete(taskId);
  asked?.answered.resolve();
  return asked;
}

/** Ends helper `taskId` while it waits for the person, and answers whether it did. */
async function stopAsking(helpers: Helpers, taskId: number, by: "byPerson" | "turn") {
  const { workspace, quitting } = helpers.options;
  if (answered(helpers, taskId) === undefined) return false;
  const withTurn = quitting?.() === true ? "appClosed" : "stopped";
  await workspace(stopHelperRun(taskId, by === "turn" ? withTurn : by));
  return true;
}

async function agree(helpers: Helpers, taskId: number): Promise<void> {
  const { deciding, options } = helpers;
  const agreed = await deciding.inTurn(async () => {
    const ids = await options.workspace(agreeTo(options.application, taskId));
    return ids.map((id) => ({ id, asked: answered(helpers, id) }));
  });
  const starts = agreed.map(async ({ id, asked }) => {
    if (asked !== undefined) await launch(helpers, id, asked.work);
  });
  await Promise.all(starts);
}

async function decline(helpers: Helpers, taskId: number): Promise<void> {
  const { options, asking, saidNo } = helpers;
  const to = asking.get(taskId)?.to;
  for (const [id, asked] of [...asking].filter((one) => one[1].to === to)) {
    // A yes that was kept first stands.
    if (!(await options.workspace(declineHelper(options.application, id)))) continue;
    saidNo.add(asked.to);
    answered(helpers, id);
  }
}

async function answer(helpers: Helpers, taskId: number, allow: boolean): Promise<void> {
  await (allow
    ? counted(helpers, agree(helpers, taskId))
    : helpers.deciding.inTurn(() => decline(helpers, taskId)));
  helpers.options.onChanged?.();
}

/** What the turn that asked hears of its helper `taskId`. */
async function statusOf(
  { workspace, parentRun, by }: HelperRunnerOptions,
  taskId: number,
): Promise<HelperStatusReply> {
  try {
    const found = await workspace(helperRunStatus(parentRun, taskId, by));
    const stopped = found.byPerson ? STOPPED_BY_PERSON : found.result;
    return {
      ok: true,
      taskId: found.taskId,
      status: found.asking ? "waitingForPerson" : found.status,
      result: found.declined ? SAID_NO : stopped,
    };
  } catch (error) {
    if (error instanceof HelperNotFound) {
      return { ok: false, message: "No helper task with that id belongs to this run." };
    }
    throw error;
  }
}

async function status({ options, asking }: Helpers, taskId: number): Promise<HelperStatusReply> {
  const asked = asking.get(taskId);
  if (asked !== undefined) {
    let timer: NodeJS.Timeout | undefined;
    const patience = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, options.patienceMs ?? PATIENCE_MS);
    });
    await Promise.race([asked.answered.promise, patience]);
    clearTimeout(timer);
  }
  return statusOf(options, taskId);
}

async function stopOne(helpers: Helpers, taskId: number): Promise<void> {
  const { options, live, asking, starting, stoppedEarly } = helpers;
  // A helper already in `live` or `asking` hears of it at once, whatever others are starting.
  if (!live.has(taskId) && !asking.has(taskId)) {
    stoppedEarly.add(taskId);
    await Promise.allSettled(starting);
    stoppedEarly.delete(taskId);
  }
  if (!(await stopAsking(helpers, taskId, "byPerson"))) {
    const helper = live.get(taskId);
    helper?.person.abort();
    await helper?.session;
    // A helper that is over and still kept as working ended with an end the app could not save.
    const kept = await statusOf(options, taskId);
    if (!kept.ok || (kept.status !== "working" && kept.status !== "waitingForPerson")) return;
    await options.workspace(stopHelperRun(taskId, "byPerson"));
  }
  options.onChanged?.();
}

async function stopAll(helpers: Helpers): Promise<void> {
  const { closing, asking, starting, live } = helpers;
  closing.abort();
  await Promise.allSettled(starting);
  await Promise.allSettled([
    ...[...asking.keys()].map((id) => stopAsking(helpers, id, "turn")),
    ...[...live.values()].map(({ session }) => session),
  ]);
}

/**
 * Creates a `ManagedHelperRunner` scoped to one parent run. Calling `stop()` or aborting `ended`
 * interrupts all active helpers and waits for their tool servers and temp folders to close.
 */
export function createHelperRunner(options: HelperRunnerOptions): ManagedHelperRunner {
  const closing = new AbortController();
  const helpers: Helpers = {
    options,
    live: new Map(),
    asking: new Map(),
    saidNo: new Set(),
    deciding: oneAtATime(),
    starting: new Set(),
    stoppedEarly: new Set(),
    closing,
  };
  const close = () => closing.abort();
  options.ended.addEventListener("abort", close, { once: true });
  if (options.ended.aborted) close();
  return {
    delegate: (input) => delegate(helpers, input),
    status: (taskId) => status(helpers, taskId),
    stop: () => stopAll(helpers),
    stopOne: (taskId) => stopOne(helpers, taskId),
    answer: (taskId, allow) => answer(helpers, taskId, allow),
  };
}
