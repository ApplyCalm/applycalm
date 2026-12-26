import { providerOfKey } from "../../../shared/providers.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { useProviderNotices } from "./use-provider-notices.ts";
import { useToolSetups } from "./use-tool-setup.ts";

interface Page extends Pick<ReturnType<typeof useProviderNotices>, "setNotices"> {
  readonly checkProviders: () => void;
  readonly checkCodex: () => void;
  /** Checks every Codex account the person added. */
  readonly checkAll: () => void;
  /** Checks each of these accounts. */
  readonly recheck: (accounts: readonly string[]) => void;
}

/** An empty value takes a saved setting away, so Codex's own default applies. */
const CODEX_DEFAULTS = { codexModel: "", codexEffort: "", codexServiceTier: "" };
const NOTHING_SET = { path: "", home: "", args: "", variables: [], models: [] };

/** What the person set for each provider's own tool, whose rows are checked anew once it changed. */
export function useOwnTools(state: SettingsState, page: Page) {
  const setups = useToolSetups(state, (key) => {
    // What the row last did was with the tool as it was.
    page.setNotices(({ [key]: _old, ...others }) => others);
    page.checkProviders();
    if (providerOfKey(key) !== "codex") return;
    if (key !== "codex") return page.recheck([key]);
    page.checkCodex();
    page.checkAll();
  });
  const onResetCodex = () => {
    // The tool goes first, as a model starts every check again, which then finds it as it is.
    if (Object.keys(setups.of("codex")).length > 0)
      void setups.change({ provider: "codex", ...NOTHING_SET });
    state.choose(CODEX_DEFAULTS);
  };
  return { setups, onResetCodex };
}
