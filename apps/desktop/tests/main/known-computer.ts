// A made-up computer with Codex, Grok Build and Claude Code, for the tests of their last answers.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { knownProviders } from "../../src/main/known-providers.ts";
import { stampIn } from "../../src/main/known-stamps.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import type { ProviderId, ProviderOverview } from "../../src/shared/providers.ts";
import type { Settings } from "../../src/shared/settings.ts";
import type { CodexOverview } from "../../src/shared/settings-info.ts";
import { toolsOf } from "./tools-of.ts";

export const root = mkdtempSync(join(tmpdir(), "applycalm-known-"));
after(() => rmSync(root, { recursive: true, force: true }));

export const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
export const SIDE = "codex-33333333-1111-4111-8111-111111111111";

/** A computer with a made-up Codex, Grok Build and Claude Code, and the app's data folder on it. */
export function computer(name: string) {
  const data = join(root, name);
  const bin = join(data, "providers", "bin");
  const homes = { own: join(data, "own"), work: join(data, "work"), side: join(data, "side") };
  for (const folder of [bin, ...Object.values(homes)]) mkdirSync(folder, { recursive: true });
  const plant = (tool: string, body = "echo 1.2.3") => {
    writeFileSync(join(bin, tool), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, tool), 0o755);
  };
  for (const tool of ["codex", "claude", "grok"]) plant(tool);
  const place = {
    data,
    searchRoots: searchRoots({
      path: "",
      home: "",
      providerRoot: join(data, "providers"),
      platform: "darwin",
    }),
    tools: toolsOf({ CODEX_HOME: homes.own }, () => settings),
    settings: (): Settings => settings,
  };
  let settings: Settings = {
    language: "en",
    appearance: "light",
    codexAccounts: [
      { id: WORK, name: "Work", home: homes.work },
      { id: SIDE, name: "Side", home: homes.side },
    ],
  };
  const file = join(data, "provider-status.json");
  const failures: unknown[] = [];
  const quitting = new AbortController();
  return {
    bin,
    homes,
    plant,
    place,
    file,
    failures,
    quitting,
    change: (next: Partial<Settings>) => {
      settings = { ...settings, ...next };
    },
    /** The store of one start of the app. */
    start: () =>
      knownProviders({
        file,
        stampOf: stampIn(place),
        failed: (error) => failures.push(error),
        quitting: quitting.signal,
      }),
  };
}

export const tool = (id: ProviderId, version = "1.2.3"): ProviderOverview => ({
  id,
  state: "found",
  version,
  binaryPath: `/made/up/${id}`,
  foundIn: "path",
  desktopApp: false,
  installable: true,
});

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
  checkedAt: "2026-12-25T08:00:00.000Z",
  missingFiles: false,
};

export const grok = {
  kind: "cli",
  provider: "grok",
  catalog: { state: "models", models: [{ id: "grok/two", name: "Two" }] },
} as const;

/** What is known, in short: each kind with its provider or account. */
export const names = (store: ReturnType<typeof knownProviders>) =>
  store.now().map((entry) => {
    if (entry.kind === "tool") return `tool ${entry.overview.id}`;
    if (entry.kind === "codex") return `codex ${entry.account ?? "own"}`;
    return entry.kind === "cli" ? `models ${entry.provider}` : entry.kind;
  });
