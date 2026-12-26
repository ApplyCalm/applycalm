// Keeps what each turn of the person's AI used, as the tools tell it in messages they send anyway:
// who, when, for what and how much, and no word of the turn itself (T3_FEATURES §8).
import { randomUUID } from "node:crypto";
import { keepUsage, type ModelCounts, startUsage } from "@applycalm/core/usage";
import type { HarnessTurn } from "@applycalm/harness-bridge/harness";
import { addTokens, type ModelUse, sum } from "@applycalm/harness-bridge/token-usage";
import { Effect } from "effect";
import type { Settings } from "../shared/settings.ts";
import { runAccount } from "./codex-accounts.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { providerOf } from "./heard-limits.ts";
import type { PickedCodex } from "./import-harness.ts";
import type { HarnessFor } from "./typed-turns.ts";
import { dropOld, type Forgetting } from "./usage-forget.ts";

export interface Counted {
  readonly harness: HarnessFor<ConfirmedProvider | undefined>;
  readonly settings: () => Settings;
  /** `data` is the folder that holds the homes of the Codex accounts. */
  readonly providers: { readonly data: string };
}

/** Its `failed` hears of counts that could not be kept too, which end no turn. */
export interface Keeping extends Forgetting {
  /** Hears that the counts changed. */
  readonly told: () => void;
  readonly now?: () => number;
}

/** The id of the account or setup a turn runs with, or null for the provider's own. */
const accountOf = ({ settings, providers: { data } }: Counted, picked: PickedCodex | undefined) =>
  // A turn with no pick is Codex's, with the account Settings names.
  picked === undefined ? runAccount(data, settings()).id : (picked.account ?? null);

/** The model the person picked, without its provider's name, or nothing where the tool chooses. */
const modelOf = (picked: PickedCodex | undefined): string =>
  picked?.piModel ??
  picked?.openCode?.model ??
  picked?.cliModel?.slice(picked.cliModel.indexOf("/") + 1) ??
  picked?.model ??
  "";

/** One count of each model, as a tool can name a model in one message and leave it out in another. */
function countsOf(used: readonly ModelUse[], picked: string): readonly ModelCounts[] {
  const byModel = new Map<string, ModelUse>();
  for (const use of used) {
    const model = use.model ?? picked;
    const had = byModel.get(model);
    const tokens = use.tokens === undefined ? had?.tokens : addTokens(had?.tokens, use.tokens);
    const costUsd = sum(had?.costUsd, use.costUsd);
    const credits = sum(had?.credits, use.credits);
    byModel.set(model, {
      ...(tokens === undefined ? {} : { tokens }),
      ...(costUsd === undefined ? {} : { costUsd }),
      ...(credits === undefined ? {} : { credits }),
      ...(use.ownKey || had?.ownKey ? { ownKey: true } : {}),
    });
  }
  return [...byModel].map(([model, { tokens, costUsd, credits, ownKey }]) => ({
    model,
    input: tokens?.input ?? null,
    cacheRead: tokens?.cacheRead ?? null,
    cacheWrite: tokens?.cacheWrite ?? null,
    output: tokens?.output ?? null,
    reasoning: tokens?.reasoning ?? null,
    costUsd: costUsd ?? null,
    credits: credits ?? null,
    ownKey: ownKey === true,
  }));
}

/** `setup`, each of whose harnesses keeps what its turns used. */
export function counting<T extends Counted>(setup: T, keeping: Keeping): T {
  const { workspace, failed, told, now = Date.now } = keeping;
  const harness: Counted["harness"] = (confirmed, ownSetup, picked, of) => {
    const made = setup.harness(confirmed, ownSetup, picked, of);
    const { application } = of ?? {};
    const by = { provider: providerOf(picked), account: accountOf(setup, picked), application };
    const model = modelOf(picked);
    const counted =
      <A extends Pick<HarnessTurn, "started" | "usage">>(
        run: (turn: A) => Effect.Effect<string, unknown>,
      ) =>
      (asked: A) =>
        Effect.suspend(() => {
          const turn = { ...by, turn: randomUUID(), at: new Date(now()).toISOString() };
          let latest: readonly ModelUse[] = [];
          let kept = dropOld(keeping).catch(failed);
          // A tool can tell its counts many times in a turn, and the last one holds them all.
          const keep = (used: readonly ModelUse[]) => {
            latest = used;
            const write = async () => {
              if (used !== latest) return;
              await workspace(keepUsage(turn, countsOf(used, model)));
              told();
            };
            kept = kept.then(write).catch(failed);
          };
          let begun = false;
          const started = () => {
            // Once, as a tool can say it again, and a turn whose counts were deleted starts no new ones.
            if (!begun)
              kept = kept
                .then(() => workspace(startUsage(turn, model)))
                .then(told)
                .catch(failed);
            begun = true;
            asked.started?.();
          };
          const ended = Effect.promise(() => kept);
          return Effect.ensuring(run({ ...asked, started, usage: keep }), ended);
        });
    return { runTurn: counted(made.runTurn), runSearch: counted(made.runSearch) };
  };
  return { ...setup, harness };
}
