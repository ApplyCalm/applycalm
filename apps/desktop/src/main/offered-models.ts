// The models a provider offers for a pick the person confirms, by the list the picker showed them.
import type { KnownProviders } from "../shared/known-providers.ts";
import type { HelperModel, TargetSources } from "./helper-targets.ts";
import type { HarnessId } from "./run-agent.ts";

/**
 * Reads what `provider` offers for a pick of `model`. It fails while its tool is missing or signed
 * out, so a list nobody could read never says that the model is gone.
 */
export type OfferedModels = (
  provider: HarnessId,
  account: string | null,
  model: string,
) => Promise<readonly HelperModel[]>;

const leveled = (models: readonly { id: string; reasoningEfforts?: readonly string[] }[]) =>
  models.map(({ id, reasoningEfforts = [] }): HelperModel => ({ id, efforts: reasoningEfforts }));

/** The list of `provider` that the last check gave, which the picker shows, if one did. */
function lastList(
  known: KnownProviders,
  provider: HarnessId,
  account: string | null,
): readonly HelperModel[] | undefined {
  for (const entry of known) {
    if (entry.kind === "tool" || (entry.account ?? null) !== account) continue;
    if (entry.kind === "codex" && provider === "codex") return entry.overview.models;
    if (entry.kind === "cli" && entry.provider === provider) return leveled(entry.catalog.models);
    if (entry.kind === "pi" && provider === "pi") return leveled(entry.models);
    if (entry.kind === "openCode" && provider === "opencode") return leveled(entry.models);
  }
  return undefined;
}

/** Takes the picker's list while it holds the model, and asks the provider again otherwise. */
export const offeredModels =
  (known: () => KnownProviders, read: TargetSources["models"]): OfferedModels =>
  async (provider, account, model) => {
    const last = lastList(known(), provider, account);
    return last?.some(({ id }) => id === model) ? last : read(provider, account);
  };
