// One CV import's run and save, in the main process (ARCHITECTURE §7, step 1). The main process
// keeps what the agent found, so Save keeps only what the review showed, and only once.
import { isDeepStrictEqual } from "node:util";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect, Result } from "effect";
import { sameFallback } from "../shared/fallback.ts";
import type { FindResult, ImportReview, ImportSave, SaveResult } from "../shared/import-review.ts";
import type { Agent } from "../shared/job.ts";
import type { Settings } from "../shared/settings.ts";
import type { TurnStop } from "./codex-provider.ts";
import type { ReadCvFile } from "./cv-files.ts";
import { reviewOf } from "./cv-import-review.ts";
import {
  type ConfirmedProvider,
  findEntries,
  type FindOutcome,
  providerQuestion,
  reasonOf,
  type Unfound,
} from "./cv-import-run.ts";
import { ChoiceRefused, NoName, saveImport } from "./cv-import-save.ts";
import type { PickedCodex } from "./import-harness.ts";
import {
  acceptsConfirmation,
  type Agreed,
  confirmAsk,
  confirmedFor,
  type ProviderAsk,
  type RunAgent,
  setupOf,
  harnessOf,
  shownAgent,
} from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

/** What any turn outside an application needs, as an import's or a look for jobs does. */
export interface AgentTurnOptions {
  /** The harness for one run in the agent's home, locked down to the provider confirmed, if any. */
  readonly harness: (
    confirmed: ConfirmedProvider | undefined,
    ownSetup: boolean,
    picked: PickedCodex,
  ) => Harness<unknown>;
  /** The folder each run makes a folder of its own in. */
  readonly runs: string;
  /** The agent Settings names for runs. */
  readonly agentOf: (picked: undefined) => RunAgent;
  readonly settings: () => Settings;
  readonly recipientRevision: () => number;
}

export interface ImportFlowOptions extends AgentTurnOptions {
  readonly workspace: Workspace;
  /** The workspace's folder, where each CV's own file is kept. */
  readonly folder: string;
}

export interface ImportFlow {
  /** The agent of a press, taken once as the person presses and handed to the run it starts. */
  readonly agent: () => RunAgent;
  /** One run with `agent`, or none when the page named `to` or Settings name another by now. */
  readonly find: (files: readonly ReadCvFile[], agent: RunAgent, to?: Agent) => Promise<FindResult>;
  /** Keeps the provider the last Read my CVs asked about, then finds again. */
  readonly confirmProvider: (files: readonly ReadCvFile[], agent: RunAgent) => Promise<FindResult>;
  readonly save: (input: ImportSave) => Promise<FlowSaved>;
  /** What the last run found, set beside My profile as it is now, or undefined with nothing. */
  readonly review: () => Promise<ImportReview | undefined>;
  /** Whether the last run's question about a provider still holds. */
  readonly asks: () => boolean;
  /**
   * Ends the run at work, which then keeps nothing (owner, 2026-12-07), and forgets what a run
   * found whose answer is still on its way to the page.
   */
  readonly stop: () => void;
  /** Ends the run at work and forgets what the last run found, as a new import starts. */
  readonly reset: () => void;
  /** Ends the run at work, waits until it has ended, Codex included, and starts none after. */
  readonly quit: () => Promise<void>;
}

/** What the review shows of `found`, beside what the profile holds. */
const reviewFor = (workspace: Workspace, found: ImportProposal) =>
  workspace(
    Effect.gen(function* () {
      return reviewOf(found, yield* loadProfile, yield* listEntries);
    }),
  );

/**
 * The one run at work, which a Stop, the next run or a quit ends, and every answer still to come,
 * which a quit waits for. After a quit, a run ends as it begins.
 */
export function openRuns() {
  let stopping = new AbortController();
  const open = new Set<Promise<unknown>>();
  let closed = false;
  return {
    stop: () => stopping.abort(),
    /** Ends the run at work and gives the signal of the next. */
    next: (): AbortSignal => {
      stopping.abort();
      stopping = new AbortController();
      if (closed) stopping.abort();
      return stopping.signal;
    },
    track: <T>(answer: Promise<T>): Promise<T> => {
      open.add(answer);
      const forget = () => open.delete(answer);
      void answer.then(forget, forget);
      return answer;
    },
    quit: async () => {
      closed = true;
      stopping.abort();
      await Promise.allSettled(open);
    },
  };
}

// A save that failed ends the run as a turn that read the same file would.
const refusedBy = (stop: TurnStop) => ({ kind: "refused", reason: reasonOf(stop) }) as const;

/**
 * Runs `turn` on `agent`, with the provider the person said yes to. One they did not comes back as
 * the question to ask, kept for the account it is about.
 */
export async function agentTurn<O extends { readonly kind: "found" }>(
  options: AgentTurnOptions,
  agent: RunAgent,
  turn: (harness: Harness<unknown>) => Promise<O | Unfound>,
  { unsaved, once }: Agreed,
) {
  if (unsaved) return refusedBy(unsaved);
  const revision = options.recipientRevision();
  const confirmed = harnessOf(agent) !== "codex" ? undefined : await confirmedFor(agent, once);
  if (confirmed instanceof Error) return refusedBy(confirmed);
  const harness = options.harness(confirmed, false, setupOf(agent));
  const outcome = await turn(harness);
  if (outcome.kind !== "provider") return outcome;
  if (revision !== options.recipientRevision()) return { kind: "cancelled" } as const;
  const { account, providerFile: file } = agent;
  return { kind: outcome.kind, ask: { provider: outcome.provider, account, file, revision } };
}

async function readEntries(
  options: ImportFlowOptions,
  agent: RunAgent,
  files: readonly ReadCvFile[],
  { stop, ...agreed }: Agreed & { readonly stop: AbortSignal },
) {
  const texts = files.map(({ name, text }) => ({ name, text }));
  const reads = (harness: Harness<unknown>): Promise<FindOutcome> =>
    findEntries(texts, harness, options.runs, stop);
  const outcome = await agentTurn(options, agent, reads, agreed);
  return outcome.kind === "found"
    ? { ...outcome, review: await reviewFor(options.workspace, outcome.proposal) }
    : outcome;
}

/** What a Save came to. Which files gave no CV is for the import that holds them to say. */
type FlowSaved =
  | Exclude<SaveResult, { kind: "saved" }>
  | Pick<Extract<SaveResult, { kind: "saved" }>, "kind" | "cvs">;

/** The provider a run asked about, kept for the account that run used. */
export type PendingProvider = ProviderAsk & { readonly revision: number };

// Once the app quits, a run's signal is stopped from the start, and a quit waits for no write.
export const keepYes = (options: AgentTurnOptions, ask: PendingProvider, stop: AbortSignal) =>
  stop.aborted ? Promise.resolve<Agreed>({}) : confirmAsk(ask, options.settings());

/** Whether `ask` is still about the agent runs start with now. */
export function currentQuestion(options: AgentTurnOptions, ask: PendingProvider, agent: RunAgent) {
  return ask.revision === options.recipientRevision() && acceptsConfirmation(agent, ask.file);
}

/** What a run is for: the agent the page named, or the question the person said yes to. */
interface Pressed {
  readonly to?: Agent | undefined;
  readonly confirmed?: PendingProvider;
  readonly agreed?: Agreed;
}

/** Why `files` go to no AI, or undefined when they go to `agent`. */
function notSent(
  options: ImportFlowOptions,
  files: readonly ReadCvFile[],
  agent: RunAgent,
  { to, confirmed }: Pressed,
): FindResult | undefined {
  if (files.length === 0) return { kind: "nothing" };
  if (confirmed && !currentQuestion(options, confirmed, agent)) return { kind: "cancelled" };
  // Files can still be read after the press, and the person can pick another AI meanwhile.
  const now = options.agentOf(undefined);
  const named = to === undefined || sameFallback(shownAgent(agent), to);
  // Another name for the same account is no other AI.
  if (named && isDeepStrictEqual({ ...agent, name: now.name }, now)) return undefined;
  return { kind: "agentChanged", now: shownAgent(now) };
}

/** What a run found, with the files it read. */
interface Found {
  readonly proposal: ImportProposal;
  readonly files: readonly ReadCvFile[];
}

/** Saves what the person kept of `found`, and each CV's own file with it. */
async function saveFound(
  { workspace, folder }: Pick<ImportFlowOptions, "workspace" | "folder">,
  { proposal, files }: Found,
  input: ImportSave,
): Promise<FlowSaved> {
  const originals = { folder, files: files.map((file) => ({ ...file, hasText: true })) };
  const saved = await workspace(Effect.result(saveImport(proposal, input, originals)));
  if (Result.isSuccess(saved)) return { kind: "saved", cvs: saved.success };
  if (saved.failure instanceof ChoiceRefused) return { kind: "refused" };
  if (saved.failure instanceof NoName) return { kind: "noName" };
  throw saved.failure;
}

export function importFlow(options: ImportFlowOptions): ImportFlow {
  let found: Found | undefined;
  let asked: PendingProvider | undefined;
  const runs = openRuns();

  const reset = () => {
    runs.stop();
    found = undefined;
    asked = undefined;
  };

  /** Ends the run at work and starts the next before anything is awaited, so a Stop reaches it. */
  const begin = (): AbortSignal => {
    reset();
    return runs.next();
  };

  const look = async (
    files: readonly ReadCvFile[],
    agent: RunAgent,
    stop: AbortSignal,
    pressed: Pressed,
  ): Promise<FindResult> => {
    const unsent = notSent(options, files, agent, pressed);
    if (unsent) return unsent;
    const answer = await readEntries(options, agent, files, { stop, ...pressed.agreed });
    // A Stop pressed as the run ended keeps nothing either (owner, 2026-12-07).
    if (answer.kind === "cancelled" || stop.aborted) return { kind: "cancelled" };
    if (answer.kind === "provider") {
      asked = answer.ask;
      return providerQuestion(asked.provider);
    }
    if (answer.kind === "refused" || answer.kind === "nothing") return answer;
    found = { proposal: answer.proposal, files: [...files] };
    return { kind: "found", review: answer.review };
  };

  const confirmProvider: ImportFlow["confirmProvider"] = async (files, agent) => {
    const ask = asked;
    const stop = begin();
    if (!ask || !currentQuestion(options, ask, agent)) return { kind: "cancelled" };
    return runs.track(
      keepYes(options, ask, stop).then((agreed) =>
        look(files, agent, stop, { confirmed: ask, agreed }),
      ),
    );
  };

  const save = async (input: ImportSave): Promise<FlowSaved> => {
    const of = found;
    if (of === undefined) return { kind: "refused" };
    const result = await saveFound(options, of, input);
    if (result.kind === "saved" && found === of) found = undefined;
    return result;
  };

  return {
    agent: () => options.agentOf(undefined),
    find: (files, agent, to) => runs.track(look(files, agent, begin(), { to })),
    confirmProvider,
    save,
    review: async () => found && (await reviewFor(options.workspace, found.proposal)),
    asks: () => asked !== undefined && currentQuestion(options, asked, options.agentOf(undefined)),
    reset,
    stop: reset,
    quit: runs.quit,
  };
}
