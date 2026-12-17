// The agent picker's made-up choices on Kestrel's turn. Beside Maya's usual ones stand names too
// long for the menu, and models that offer no reasoning level or no speed.
import type { CodexOverview } from "../../../shared/settings-info.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { CodexView } from "../../settings/providers/provider-status.ts";
import { ACCOUNTS, CODEX, TRAITS } from "./providers.ts";

/** An account whose name Maya typed longer than the menu's column is wide. */
export const LONG_ACCOUNT: CodexAccount = {
  id: "codex-3d7a9e52-6c1f-4b08-8e2d-5f4a1c9b7d36",
  name: "Freelance clients and side projects, winter 2026",
};
export const PICKER_ACCOUNTS: readonly CodexAccount[] = [...ACCOUNTS, LONG_ACCOUNT];

/** A model with no reasoning level and no speed. */
export const BARE_MODEL = "GPT-6.2-Mini";
/** A model with no reasoning level and one speed, whose name is wider than the menu. */
export const SLOW_MODEL = "GPT-6.2-Flex";
export const SLOW_SPEED =
  "Flex, which waits for a quiet hour, takes as long as it needs and costs half as much as Standard";
/** A model with two reasoning levels and no speed. */
export const PLAIN_MODEL = "GPT-6.2-Lumen";
/** A model whose name is wider than the menu's column. */
export const WIDE_MODEL = "GPT-6.2-Sol with a wider context window";
const WIDE_ID = `gpt-6.2-sol-${"wide".repeat(22)}`;

const PICKER_CODEX: CodexOverview = {
  ...CODEX,
  models: [
    ...CODEX.models,
    {
      id: WIDE_ID,
      displayName: WIDE_MODEL,
      isDefault: false,
      ...TRAITS,
      efforts: [...TRAITS.efforts, "constructor"],
      speeds: [...TRAITS.speeds, { id: "toString", name: "Quiet" }],
    },
    {
      id: "gpt-6.2-mini",
      displayName: BARE_MODEL,
      isDefault: false,
      efforts: [],
      defaultEffort: null,
      speeds: [],
      defaultSpeed: "default",
    },
    {
      id: "gpt-6.2-lumen",
      displayName: PLAIN_MODEL,
      isDefault: false,
      efforts: ["low", "medium"],
      defaultEffort: "low",
      speeds: [],
      defaultSpeed: "default",
    },
    {
      id: "gpt-6.2-flex",
      displayName: SLOW_MODEL,
      isDefault: false,
      efforts: [],
      defaultEffort: null,
      speeds: [{ id: "flex", name: SLOW_SPEED }],
      defaultSpeed: "default",
    },
  ],
};

/** The catalog of an account. In the long-named one Codex's own model is the wide-named one. */
export const pickerCatalog = (account: string | null): Promise<CodexOverview> =>
  Promise.resolve(
    account === LONG_ACCOUNT.id ? { ...PICKER_CODEX, ownModel: WIDE_ID } : PICKER_CODEX,
  );

/** The event whose detail answers the Work account's waiting reads: "failed", or its models. */
export const MODELS_LATER = "preview-models-later";

/**
 * A Codex that reads the Work account's models only when the test answers, as a slow Codex does,
 * and fails the read when told to. The other accounts answer at once.
 */
export const laterCatalog = (account: string | null): Promise<CodexView> =>
  account === ACCOUNTS[0]?.id
    ? new Promise((resolve) => {
        const answer = (event: Event) =>
          resolve(
            event instanceof CustomEvent && event.detail === "failed" ? "failed" : PICKER_CODEX,
          );
        addEventListener(MODELS_LATER, answer, { once: true });
      })
    : pickerCatalog(account);

/** The event that hands the preview the picks made since the last one, as the app takes them. */
export const PICKS_LATER = "preview-picks-later";
