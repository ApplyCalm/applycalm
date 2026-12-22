// One CV import's run and save, in the main process (ARCHITECTURE §7, step 1). The main process
// keeps what the agent found, so Save keeps only what the review showed, and only once.
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import type { ImportFileText } from "@applycalm/harness-bridge/tools/import-task";
import { Effect, Result } from "effect";
import type { FindResult, ImportSave, SaveResult } from "../shared/import-review.ts";
import type { Settings } from "../shared/settings.ts";
import { providerForTurn, type TurnStop } from "./codex-provider.ts";
import { reviewOf } from "./cv-import-review.ts";
import { type ConfirmedProvider, findEntries, reasonOf } from "./cv-import-run.ts";
import { ChoiceRefused, NoName, saveImport } from "./cv-import-save.ts";
import type { PickedCodex } from "./import-harness.ts";
import {
  acceptsConfirmation,
  confirmAsk,
  type ProviderAsk,
  type RunAgent,
  setupOf,
  stopFor,
  harnessOf,
} from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface ImportFlowOptions {
  /** The harness for one run in the agent's home, locked down to the provider confirmed, if any. */
  readonly harness: (
    confirmed: ConfirmedProvider | undefined,
    ownSetup: boolean,
    picked: PickedCodex,
  ) => Harness<unknown>;
  /** The folder each run makes a folder of its own in. */
  readonly runs: string;
  /** The agent Settings names for runs, read once as each run starts. */
  readonly agentOf: (picked: undefined) => RunAgent;
  readonly settings: () => Settings;
  readonly recipientRevision: () => number;
  readonly workspace: Workspace;
}

export interface ImportFlow {
  readonly find: (files: readonly ImportFileText[]) => Promise<FindResult>;
  /** Keeps the provider the last Find entries asked about, then finds again. */
  readonly confirmProvider: (files: readonly ImportFileText[]) => Promise<FindResult>;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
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

// The lockdown asks only when the person's settings name a provider, by name or by address.
const providerLabel = ({ name, address }: ConfirmedProvider) => address ?? name ?? "";

/** What the review shows of `found`, beside what the profile holds. */
const reviewFor = (workspace: Workspace, found: ImportProposal) =>
  workspace(
    Effect.gen(function* () {
      return reviewOf(found, yield* loadProfile, yield* listEntries);
    }),
  );

/**
 * The import's run at work, which a Stop, a new import or a quit ends, and every look not yet
 * answered, which a quit waits for. After a quit, a run ends as it begins.
 */
function importRuns() {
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

async function readEntries(
  options: ImportFlowOptions,
  agent: RunAgent,
  files: readonly ImportFileText[],
  stop: AbortSignal,
) {
  const revision = options.recipientRevision();
  const confirmed =
    harnessOf(agent) !== "codex"
      ? undefined
      : stopFor(agent, await providerForTurn(agent.providerFile));
  if (confirmed instanceof Error) return { kind: "refused", reason: reasonOf(confirmed) } as const;
  const harness = options.harness(confirmed, false, setupOf(agent));
  const outcome = await findEntries(files, harness, options.runs, stop);
  if (outcome.kind === "provider") {
    if (revision !== options.recipientRevision()) return { kind: "cancelled" } as const;
    const { account, providerFile: file } = agent;
    return { kind: outcome.kind, ask: { provider: outcome.provider, account, file, revision } };
  }
  return outcome.kind === "found"
    ? { ...outcome, review: await reviewFor(options.workspace, outcome.proposal) }
    : outcome;
}

type PendingProvider = ProviderAsk & { readonly revision: number };

// A save that failed ends the run as a turn that read the same file would.
const refusedBy = (stop: TurnStop) => ({ kind: "refused", reason: reasonOf(stop) }) as const;

// Once the app quits, a run's signal is stopped from the start, and a quit waits for no write.
const keep = (options: ImportFlowOptions, ask: PendingProvider, stop: AbortSignal) =>
  stop.aborted ? Promise.resolve(undefined) : confirmAsk(ask, options.settings());

function currentQuestion(options: ImportFlowOptions, ask: PendingProvider, agent: RunAgent) {
  return ask.revision === options.recipientRevision() && acceptsConfirmation(agent, ask.file);
}

export function importFlow(options: ImportFlowOptions): ImportFlow {
  const { workspace } = options;
  let proposal: ImportProposal | undefined;
  // The provider a run asked about, kept for the account that run used.
  let asked: PendingProvider | undefined;
  // The run at work. A Stop or a new import ends it, and a run that ended keeps nothing.
  const runs = importRuns();

  const reset = () => {
    runs.stop();
    proposal = undefined;
    asked = undefined;
  };

  /** Ends the run at work and starts the next before anything is awaited, so a Stop reaches it. */
  const begin = (): AbortSignal => {
    reset();
    return runs.next();
  };

  const look = async (
    files: readonly ImportFileText[],
    stop: AbortSignal,
    confirmed?: PendingProvider,
    unsaved?: TurnStop,
  ): Promise<FindResult> => {
    if (files.length === 0) return { kind: "nothing" };
    const agent = options.agentOf(undefined);
    if (confirmed && !currentQuestion(options, confirmed, agent)) return { kind: "cancelled" };
    const answer = unsaved ? refusedBy(unsaved) : await readEntries(options, agent, files, stop);
    // A Stop pressed as the run ended keeps nothing either (owner, 2026-12-07).
    if (answer.kind === "cancelled" || stop.aborted) return { kind: "cancelled" };
    if (answer.kind === "provider") {
      asked = answer.ask;
      return { kind: "provider", provider: providerLabel(asked.provider) };
    }
    if (answer.kind === "refused" || answer.kind === "nothing") return answer;
    proposal = answer.proposal;
    return { kind: "found", review: answer.review };
  };

  const confirmProvider = (files: readonly ImportFileText[]): Promise<FindResult> => {
    const ask = asked;
    const stop = begin();
    if (!ask || !currentQuestion(options, ask, options.agentOf(undefined)))
      return Promise.resolve({ kind: "cancelled" });
    return runs.track(keep(options, ask, stop).then((unsaved) => look(files, stop, ask, unsaved)));
  };

  const save = async (input: ImportSave): Promise<SaveResult> => {
    if (proposal === undefined) return { kind: "refused" };
    const saved = await workspace(Effect.result(saveImport(proposal, input)));
    if (Result.isSuccess(saved)) {
      proposal = undefined;
      return { kind: "saved" };
    }
    if (saved.failure instanceof ChoiceRefused) return { kind: "refused" };
    if (saved.failure instanceof NoName) return { kind: "noName" };
    throw saved.failure;
  };

  return {
    find: (files) => runs.track(look(files, begin())),
    confirmProvider,
    save,
    reset,
    stop: reset,
    quit: runs.quit,
  };
}
