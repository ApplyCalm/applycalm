import { useCallback, useState } from "react";
import type { ProviderId } from "../../shared/providers.ts";
import type { Settings } from "../../shared/settings.ts";
import type { ToolCheck } from "../../shared/tool-calls.ts";
import { toolSetupOf, withTool } from "../../shared/tool-setup.ts";
import type { ToolSetups } from "../settings/providers/use-tool-setup.ts";
import { SETUPS } from "./data/setups.ts";
import { NO_FAULTS, OWN_SETUP } from "./data/tool-setups.ts";

const HOME = "/Users/maya";
const NOTHING: Settings = { language: "en", appearance: "system", setups: SETUPS };

/** Settings of Maya's tools that the page keeps for as long as it shows. `own` names their faults. */
export function usePreviewSetups(id: ProviderId, own: ToolCheck | undefined): ToolSetups {
  const start = own ? withTool(NOTHING, { provider: id, ...OWN_SETUP }, HOME) : NOTHING;
  const [settings, save] = useState(start);
  const [page, open] = useState({ id, own });
  if (page.id !== id || page.own !== own) {
    open({ id, own });
    save(start);
  }
  const check = useCallback(() => Promise.resolve(own ?? NO_FAULTS), [own]);
  return {
    of: (tool) => toolSetupOf(settings, tool),
    change: (change) => {
      save((now) => withTool(now, change, HOME));
      return Promise.resolve("saved");
    },
    check,
    browse: () => Promise.resolve(undefined),
  };
}
