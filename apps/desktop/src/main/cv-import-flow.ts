// One CV import's run and save, in the main process (ARCHITECTURE §7, step 1). The main process
// keeps what the agent found, so Save keeps only what the review showed, and only once.
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import type { ImportFileText } from "@applycalm/harness-bridge/tools/import-task";
import { Effect, Result } from "effect";
import type { FindResult, ImportSave, SaveResult } from "../shared/import-review.ts";
import type { Settings } from "../shared/settings.ts";
import { providerStore } from "./codex-provider.ts";
import { reviewOf } from "./cv-import-review.ts";
import { type ConfirmedProvider, findEntries } from "./cv-import-run.ts";
import { ChoiceRefused, NoName, saveImport } from "./cv-import-save.ts";
import type { PickedCodex } from "./import-harness.ts";
import { confirmAsk, type ProviderAsk, type RunAgent, setupOf } from "./run-agent.ts";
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
  readonly workspace: Workspace;
}

export interface ImportFlow {
  readonly find: (files: readonly ImportFileText[]) => Promise<FindResult>;
  /** Keeps the provider the last Find entries asked about, then finds again. */
  readonly confirmProvider: (files: readonly ImportFileText[]) => Promise<FindResult>;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
  /** Ends the run at work, which then keeps nothing (owner, 2026-12-07). */
  readonly stop: () => void;
  /** Forgets what the last run found, as a new import starts. */
  readonly reset: () => void;
}

// The lockdown asks only when the person's settings name a provider, by name or by address.
const providerLabel = ({ name, address }: ConfirmedProvider) => address ?? name ?? "";

export function importFlow(options: ImportFlowOptions): ImportFlow {
  const { workspace } = options;
  let proposal: ImportProposal | undefined;
  // The provider a run asked about, kept for the account that run used.
  let asked: ProviderAsk | undefined;
  // Each reset starts a new run, so a run that ends after it keeps nothing for Save or the question.
  let runs = 0;
  let stopping = new AbortController();

  const reset = () => {
    runs += 1;
    proposal = undefined;
    asked = undefined;
  };

  const find = async (files: readonly ImportFileText[]): Promise<FindResult> => {
    reset();
    const run = runs;
    if (files.length === 0) return { kind: "nothing" };
    const stopper = new AbortController();
    stopping = stopper;
    const agent = options.agentOf(undefined);
    const confirmed = await providerStore(agent.providerFile).read();
    const harness = options.harness(confirmed, false, setupOf(agent));
    const outcome = await findEntries(files, harness, options.runs, stopper.signal);
    if (outcome.kind === "cancelled") return outcome;
    const current = run === runs;
    if (outcome.kind === "provider") {
      if (current)
        asked = { provider: outcome.provider, account: agent.account, file: agent.providerFile };
      return { kind: "provider", provider: providerLabel(outcome.provider) };
    }
    if (outcome.kind === "refused" || outcome.kind === "nothing") return outcome;
    const found = outcome.proposal;
    if (current) proposal = found;
    const review = await workspace(
      Effect.gen(function* () {
        return reviewOf(found, yield* loadProfile, yield* listEntries);
      }),
    );
    return { kind: "found", review };
  };

  const confirmProvider = async (files: readonly ImportFileText[]): Promise<FindResult> => {
    await confirmAsk(asked, options.settings());
    return find(files);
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

  return { find, confirmProvider, save, reset, stop: () => stopping.abort() };
}
