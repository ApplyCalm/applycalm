// One CV import's run and save, in the main process (ARCHITECTURE §7, step 1). The main process
// keeps what the agent found, so Save keeps only what the review showed, and only once.
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect, Result } from "effect";
import type { FindResult, ImportSave, SaveResult } from "../shared/import-review.ts";
import { sameFallback } from "../shared/fallback.ts";
import type { Agent } from "../shared/job.ts";
import type { Settings } from "../shared/settings.ts";
import type { TurnStop } from "./codex-provider.ts";
import type { ReadCvFile } from "./cv-files.ts";
import { reviewOf } from "./cv-import-review.ts";
import {
  type ConfirmedProvider,
  findEntries,
  providerQuestion,
  reasonOf,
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
  /** The workspace's folder, where each CV's own file is kept. */
  readonly folder: string;
}

export interface ImportFlow {
  /** Reads the files with `to`, the agent the page names, and with no other. */
  readonly find: (files: readonly ReadCvFile[], to?: Agent) => Promise<FindResult>;
  /** Keeps the provider the last Read my CVs asked about, then finds again. */
  readonly confirmProvider: (files: readonly ReadCvFile[]) => Promise<FindResult>;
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

// A save that failed ends the run as a turn that read the same file would.
const refusedBy = (stop: TurnStop) => ({ kind: "refused", reason: reasonOf(stop) }) as const;

async function readEntries(
  options: ImportFlowOptions,
  agent: RunAgent,
  files: readonly ReadCvFile[],
  { stop, unsaved, once }: Agreed & { readonly stop: AbortSignal },
) {
  if (unsaved) return refusedBy(unsaved);
  const revision = options.recipientRevision();
  const confirmed = harnessOf(agent) !== "codex" ? undefined : await confirmedFor(agent, once);
  if (confirmed instanceof Error) return refusedBy(confirmed);
  const harness = options.harness(confirmed, false, setupOf(agent));
  const texts = files.map(({ name, text }) => ({ name, text }));
  const outcome = await findEntries(texts, harness, options.runs, stop);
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

// Once the app quits, a run's signal is stopped from the start, and a quit waits for no write.
const keep = (options: ImportFlowOptions, ask: PendingProvider, stop: AbortSignal) =>
  stop.aborted ? Promise.resolve<Agreed>({}) : confirmAsk(ask, options.settings());

function currentQuestion(options: ImportFlowOptions, ask: PendingProvider, agent: RunAgent) {
  return ask.revision === options.recipientRevision() && acceptsConfirmation(agent, ask.file);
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
): Promise<SaveResult> {
  const originals = { folder, files: files.map((file) => ({ ...file, hasText: true })) };
  const saved = await workspace(Effect.result(saveImport(proposal, input, originals)));
  if (Result.isSuccess(saved)) return { kind: "saved" };
  if (saved.failure instanceof ChoiceRefused) return { kind: "refused" };
  if (saved.failure instanceof NoName) return { kind: "noName" };
  throw saved.failure;
}

export function importFlow(options: ImportFlowOptions): ImportFlow {
  let found: Found | undefined;
  // The provider a run asked about, kept for the account that run used.
  let asked: PendingProvider | undefined;
  // The run at work. A Stop or a new import ends it, and a run that ended keeps nothing.
  const runs = importRuns();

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
    stop: AbortSignal,
    confirmed?: PendingProvider,
    agreed: Agreed = {},
  ): Promise<FindResult> => {
    if (files.length === 0) return { kind: "nothing" };
    const agent = options.agentOf(undefined);
    if (confirmed && !currentQuestion(options, confirmed, agent)) return { kind: "cancelled" };
    const answer = await readEntries(options, agent, files, { stop, ...agreed });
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

  const confirmProvider = (files: readonly ReadCvFile[]): Promise<FindResult> => {
    const ask = asked;
    const stop = begin();
    if (!ask || !currentQuestion(options, ask, options.agentOf(undefined)))
      return Promise.resolve({ kind: "cancelled" });
    return runs.track(keep(options, ask, stop).then((agreed) => look(files, stop, ask, agreed)));
  };

  const save = async (input: ImportSave): Promise<SaveResult> => {
    if (found === undefined) return { kind: "refused" };
    const result = await saveFound(options, found, input);
    if (result.kind === "saved") found = undefined;
    return result;
  };

  return {
    find: async (files, to) => {
      const stop = begin();
      const agent = shownAgent(options.agentOf(undefined));
      if (to !== undefined && !sameFallback(agent, to)) return { kind: "agentChanged", now: agent };
      return runs.track(look(files, stop));
    },
    confirmProvider,
    save,
    reset,
    stop: reset,
    quit: runs.quit,
  };
}
