// What Maya typed for one provider's tool: made-up places, arguments and variables.
import type { ProviderId, ProviderOverview, ProvidersOverview } from "../../../shared/providers.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import type { ToolCheck } from "../../../shared/tool-calls.ts";
import type { ToolSetup } from "../../../shared/tool-setup.ts";
import { CODEX, CODEX_MISSING, missing, PROVIDERS } from "./providers.ts";

const OWN_PATH = "/Users/maya/tools/agent";

export const OWN_SETUP: ToolSetup = {
  path: OWN_PATH,
  home: "/Users/maya/agents/work",
  args: '--verbose --add-dir "/Users/maya/job notes"',
  variables: [
    { name: "SAMPLE_API_KEY", sensitive: true },
    { name: "SAMPLE_BASE_URL", sensitive: false, value: "https://ai.example.com/v1" },
  ],
};

export const NO_FAULTS: ToolCheck = { unreadable: [], encrypts: true };
export const OWN_FAULTS: ToolCheck = {
  path: "noFile",
  home: "notFolder",
  unreadable: ["SAMPLE_API_KEY"],
  encrypts: false,
};

const atOwnPath = (provider: ProviderOverview, check: ToolCheck): ProviderOverview =>
  check.path === undefined
    ? {
        ...provider,
        state: "found",
        version: provider.version || "1.0.0",
        binaryPath: OWN_PATH,
        foundIn: "configured",
      }
    : missing(provider.id, provider.installable);

/** Maya's providers once a check looked at the path typed for one of them. */
export const providersAtOwnPath = (id: ProviderId, check: ToolCheck): ProvidersOverview => ({
  ...PROVIDERS,
  providers: PROVIDERS.providers.map((each) => (each.id === id ? atOwnPath(each, check) : each)),
});

export function codexAtOwnPath(id: ProviderId, check: ToolCheck): CodexOverview {
  if (id !== "codex") return CODEX;
  return check.path === undefined
    ? { ...CODEX, binaryPath: OWN_PATH, configuredPath: OWN_PATH }
    : { ...CODEX_MISSING, configuredPath: OWN_PATH };
}
