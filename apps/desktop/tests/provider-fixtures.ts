// The page tests need the same answers without creating the main tests’ temporary folders.
import type { ProviderId, ProviderOverview } from "../src/shared/providers.ts";
import type { CodexOverview } from "../src/shared/settings-info.ts";

export const EARLIER = "2026-12-25T08:00:00.000Z";

export const codex: CodexOverview = {
  state: "ready",
  binaryPath: "/made/up/codex",
  configuredPath: null,
  version: "1.2.3",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: "plain",
  ownModel: "plain",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [],
  checkedAt: EARLIER,
  missingFiles: false,
};

export const tool = (id: ProviderId, given: Partial<ProviderOverview> = {}): ProviderOverview => ({
  id,
  state: "found",
  version: "1.2.3",
  binaryPath: `/made/up/${id}`,
  foundIn: "path",
  desktopApp: false,
  installable: true,
  ...given,
});
