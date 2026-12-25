// Maya's providers: Codex signed in, two others installed, the rest not found.
import type { ProviderOverview, ProvidersOverview } from "../../../shared/providers.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { AgentWords } from "../model.ts";
import { at } from "./time.ts";

const CHECKED = at(11, 18).toISOString();
const CODEX_PATH = "/Users/maya/.local/bin/codex";

export const missing = (id: ProviderOverview["id"], installable: boolean): ProviderOverview => ({
  id,
  state: "missing",
  version: "",
  binaryPath: null,
  foundIn: null,
  desktopApp: false,
  installable,
});

export const PROVIDERS: ProvidersOverview = {
  checkedAt: CHECKED,
  providers: [
    {
      id: "codex",
      state: "found",
      version: "0.174.0",
      binaryPath: CODEX_PATH,
      foundIn: "vendor",
      desktopApp: false,
      installable: true,
    },
    {
      id: "claude",
      state: "found",
      version: "2.1.4",
      binaryPath: "/Users/maya/.local/bin/claude",
      foundIn: "vendor",
      desktopApp: true,
      installable: true,
    },
    { ...missing("antigravity", true), desktopApp: true },
    {
      id: "opencode",
      state: "found",
      version: "1.14.2",
      binaryPath: "/opt/homebrew/bin/opencode",
      foundIn: "path",
      desktopApp: false,
      installable: true,
    },
    missing("grok", true),
    missing("kiro", false),
    missing("pi", false),
  ],
};

/** A computer where ApplyCalm finds no provider, though Antigravity's desktop app is there. */
export const NO_PROVIDERS: ProvidersOverview = {
  checkedAt: CHECKED,
  providers: PROVIDERS.providers.map((provider) => ({
    ...missing(provider.id, provider.installable),
    desktopApp: provider.id === "antigravity",
  })),
};

/** What Codex 0.174's catalog offers its current models, without the effort a locked run drops. */
export const TRAITS = {
  efforts: ["low", "medium", "high", "xhigh", "max"],
  defaultEffort: "low",
  speeds: [{ id: "priority", name: "Fast" }],
  defaultSpeed: "default",
};

export const CODEX: CodexOverview = {
  state: "ready",
  binaryPath: CODEX_PATH,
  configuredPath: null,
  version: "0.174.0",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: "gpt-6.2-sol",
  ownModel: "gpt-6.2-sol",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [
    { id: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true, ...TRAITS },
    { id: "gpt-6.2-astra", displayName: "GPT-6.2-Astra", isDefault: false, ...TRAITS },
  ],
  checkedAt: CHECKED,
  missingFiles: false,
};

/** A Codex set up for a provider that needs no OpenAI sign-in, so it runs with no account. */
export const CODEX_NO_ACCOUNT: CodexOverview = { ...CODEX, accountKind: null };

export const CODEX_SIGNED_OUT: CodexOverview = {
  ...CODEX,
  state: "signedOut",
  signedIn: false,
  accountKind: null,
};

export const CODEX_MISSING: CodexOverview = {
  ...CODEX_SIGNED_OUT,
  state: "missing",
  binaryPath: null,
  version: "",
  activeModel: null,
  ownModel: null,
  models: [],
};

/** The person's own Codex, with Codex's own model, reasoning and speed. */
export const OWN_CODEX: AgentWords = { name: null, model: null, effort: null, serviceTier: null };

/** Maya's Work account, on another model, with high reasoning and Fast. */
export const WORK_CODEX: AgentWords = {
  name: "Work",
  model: "gpt-6.2-astra",
  effort: "high",
  serviceTier: "priority",
};

/** Maya's other Codex accounts: one for work in a folder ApplyCalm made, one in a folder she picked. */
/** A name the preview never finishes adding, so a test can press keys while it adds. */
export const STILL_ADDING = "Freelance";

export const ACCOUNTS: readonly CodexAccount[] = [
  { id: "codex-5b1f0c2e-8d4a-4c1b-9e7f-2a6d3c8b1e40", name: "Work" },
  {
    id: "codex-9c3e7a14-2f6b-4d8e-a1c5-7b0e4f2d9a63",
    name: "Side projects",
    home: "/Users/maya/codex-side",
  },
];
