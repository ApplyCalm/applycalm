// One CV import's run and save, in the main process (ARCHITECTURE §7, step 1). The main process
// keeps what the agent found, so Save keeps only what the review showed, and only once.
import { listEntries, loadProfile } from "@applycalm/core/profile";
import { PINNED_VERSION } from "@applycalm/harness-bridge/codex/probe";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import type { ImportFileText } from "@applycalm/harness-bridge/tools/import-task";
import { Effect, Result } from "effect";
import type { FindResult, ImportSave, SaveResult } from "../shared/import-review.ts";
import type { ProviderStore } from "./codex-provider.ts";
import { reviewOf } from "./cv-import-review.ts";
import { type ConfirmedProvider, findEntries } from "./cv-import-run.ts";
import { ChoiceRefused, NoName, saveImport } from "./cv-import-save.ts";
import type { Workspace } from "./workspace.ts";

export interface ImportFlowOptions {
  /** The harness for one run, locked down to the provider the person confirmed, if any. */
  readonly harness: (confirmed: ConfirmedProvider | undefined) => Harness<unknown>;
  /** The folder each run makes a folder of its own in. */
  readonly runs: string;
  readonly providers: ProviderStore;
  readonly workspace: Workspace;
}

export interface ImportFlow {
  readonly find: (files: readonly ImportFileText[]) => Promise<FindResult>;
  /** Keeps the provider the last Find entries asked about, then finds again. */
  readonly confirmProvider: (files: readonly ImportFileText[]) => Promise<FindResult>;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
  /** Forgets what the last run found, as a new import starts. */
  readonly reset: () => void;
}

// The lockdown asks only when the person's settings name a provider, by name or by address.
const providerLabel = ({ name, address }: ConfirmedProvider) => address ?? name ?? "";

export function importFlow(options: ImportFlowOptions): ImportFlow {
  const { workspace, providers } = options;
  let proposal: ImportProposal | undefined;
  let asked: ConfirmedProvider | undefined;
  // Each reset starts a new run, so a run that ends after it keeps nothing for Save or the question.
  let runs = 0;

  const reset = () => {
    runs += 1;
    proposal = undefined;
    asked = undefined;
  };

  const find = async (files: readonly ImportFileText[]): Promise<FindResult> => {
    reset();
    const run = runs;
    if (files.length === 0) return { kind: "nothing" };
    const harness = options.harness(await providers.read());
    const outcome = await findEntries(files, harness, options.runs);
    const current = run === runs;
    if (outcome.kind === "provider") {
      if (current) asked = outcome.provider;
      return { kind: "provider", provider: providerLabel(outcome.provider) };
    }
    if (outcome.kind === "refused") return { ...outcome, version: PINNED_VERSION };
    if (outcome.kind === "nothing") return outcome;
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
    if (asked !== undefined) await providers.write(asked);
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

  return { find, confirmProvider, save, reset };
}
