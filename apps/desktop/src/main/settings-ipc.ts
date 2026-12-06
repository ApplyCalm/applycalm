// IPC handlers for Settings live sections: providers, Codex setup, confirmed sites, export and
// diagnostics.
import { app, type BrowserWindow, clipboard, dialog, shell } from "electron";
import { Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { backupDatabase } from "@applycalm/core/storage";
import { CHANNELS } from "../shared/bridge.ts";
import { PROVIDER_IDS, ProviderIdSchema } from "../shared/providers.ts";
import { type CodexAccountRef, CodexAccountRefSchema, type Settings } from "../shared/settings.ts";
import {
  type CodexBinaryChoice,
  type CodexSignInResult,
  type CodexStatus,
  type ExportResult,
  SiteIdSchema,
} from "../shared/settings-info.ts";
import { accountUse, envFor } from "./codex-accounts.ts";
import { probeCodexOverview, runCodexSignIn } from "./codex-settings.ts";
import { handle } from "./ipc.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { checkProvider, providerInstalls } from "./provider-check.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { buildDiagnostics, defaultCodexVersion, readCodexStatus } from "./settings-info.ts";
import type { Workspace } from "./workspace.ts";
import { exportWorkspace } from "./workspace-export.ts";

export interface SettingsInfoServices {
  readonly workspace: Workspace;
  readonly folder: string;
  /** ApplyCalm's data folder, which holds the Codex accounts' folders. */
  readonly data: string;
  readonly runsDir: string;
  readonly codexEnv: Readonly<Record<string, string>>;
  /** Where providers' tools are looked for: the person's own folders, or a test's. */
  readonly searchRoots: SearchRoots;
  readonly settings: () => Settings;
}

/** Codex's environment in `account`'s home, or in the person's own when null. */
function envOf(services: SettingsInfoServices, account: CodexAccountRef) {
  return envFor(services.codexEnv, accountUse(services.data, services.settings(), account).home);
}

/** The Codex Settings and the runs use: the path the person set, or the one ApplyCalm finds. */
function codexConfig(services: SettingsInfoServices) {
  const current = services.settings();
  const configuredPath = current.codexPath?.trim() || null;
  const selectedModel = current.codexModel?.trim() || null;
  const found = findTool(PROVIDERS.codex, services.searchRoots, configuredPath);
  return { binaryPath: found?.path ?? null, configuredPath, selectedModel };
}

function serveCodexSignIn(
  window: BrowserWindow,
  services: SettingsInfoServices,
  overview: (account: CodexAccountRef) => ReturnType<typeof probeCodexOverview>,
): void {
  let activeLogin: AbortController | undefined;
  window.once("closed", () => activeLogin?.abort());
  handle(window, CHANNELS.cancelCodexSignIn, Schema.Undefined, () => {
    activeLogin?.abort();
  });
  handle(window, CHANNELS.signInCodex, CodexAccountRefSchema, async (account) => {
    activeLogin?.abort();
    const controller = new AbortController();
    activeLogin = controller;
    try {
      const outcome = await runCodexSignIn({
        binaryPath: codexConfig(services).binaryPath,
        env: envOf(services, account),
        runsDir: services.runsDir,
        openBrowser: (url) => shell.openExternal(url),
        signal: controller.signal,
      });
      if (outcome !== "signedIn") return { kind: outcome } satisfies CodexSignInResult;
      return { kind: "signedIn", overview: await overview(account) } satisfies CodexSignInResult;
    } finally {
      if (activeLogin === controller) activeLogin = undefined;
    }
  });
}

function serveCodexSetup(window: BrowserWindow, services: SettingsInfoServices): void {
  const inspecting = oneAtATime();
  const overview = (account: CodexAccountRef) =>
    inspecting.inTurn(() => {
      const cfg = codexConfig(services);
      const env = envOf(services, account);
      return probeCodexOverview({ ...cfg, env, runsDir: services.runsDir });
    });

  handle(window, CHANNELS.getCodexOverview, CodexAccountRefSchema, overview);
  handle(
    window,
    CHANNELS.chooseCodexBinary,
    Schema.Undefined,
    async (): Promise<CodexBinaryChoice> => {
      const picked = await dialog.showOpenDialog(window, { properties: ["openFile"] });
      const chosen = picked.filePaths[0];
      return picked.canceled || chosen === undefined
        ? { kind: "cancelled" }
        : { kind: "chosen", path: chosen };
    },
  );
  serveCodexSignIn(window, services, overview);
}

/** Serves every provider's check, its vendor's install script and its guide. */
function serveProviders(window: BrowserWindow, services: SettingsInfoServices): void {
  const checking = oneAtATime();
  const { searchRoots, codexEnv } = services;
  // A closed window stops the install it started, with every program its script started.
  const closed = new AbortController();
  window.once("closed", () => closed.abort());
  const install = providerInstalls(searchRoots, codexEnv, closed.signal);
  handle(window, CHANNELS.getProviders, Schema.Undefined, () =>
    checking.inTurn(async () => {
      const configured = codexConfig(services).configuredPath;
      const providers = await Promise.all(
        PROVIDER_IDS.map((id) =>
          checkProvider(PROVIDERS[id], searchRoots, codexEnv, id === "codex" ? configured : null),
        ),
      );
      return { providers, checkedAt: new Date().toISOString() };
    }),
  );
  handle(window, CHANNELS.installProvider, ProviderIdSchema, (id) => install(PROVIDERS[id]));
  handle(window, CHANNELS.openProviderGuide, ProviderIdSchema, async (id) => {
    await shell.openExternal(PROVIDERS[id].guide);
  });
}

/** Serves the Settings page's Codex setup, confirmed site list, export, and diagnostics. */
export function serveSettingsInfo(window: BrowserWindow, services: SettingsInfoServices): void {
  const [probing, exporting] = [oneAtATime(), oneAtATime()];
  const probe = () =>
    probing.inTurn(async (): Promise<CodexStatus> => {
      const found = codexConfig(services).binaryPath;
      if (found === null) return { kind: "missing" };
      return readCodexStatus(() => defaultCodexVersion(services.codexEnv, found));
    });
  handle(window, CHANNELS.getCodexStatus, Schema.Undefined, probe);
  serveCodexSetup(window, services);
  serveProviders(window, services);
  handle(window, CHANNELS.listConfirmedSites, Schema.Undefined, async () => {
    const rows = await services.workspace(listConfirmedSites);
    return rows.map((row) => ({
      id: String(row.id),
      applicationId: String(row.applicationId),
      domain: row.domain,
      company: row.company,
      roleTitle: row.roleTitle,
      confirmedAt: row.confirmedAt,
    }));
  });
  handle(window, CHANNELS.revokeConfirmedSite, SiteIdSchema, (id) =>
    services.workspace(revokeConfirmedSite(Number(id))),
  );
  handle(window, CHANNELS.copyDiagnostics, Schema.Undefined, async () => {
    const codex = await probe();
    const text = buildDiagnostics({
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? "unknown",
      nodeVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      codex,
    });
    await clipboard.writeText(text);
    return text;
  });
  handle(window, CHANNELS.exportWorkspace, Schema.Undefined, (): Promise<ExportResult> =>
    exporting.inTurn(async (): Promise<ExportResult> => {
      const picked = await dialog.showOpenDialog(window, {
        properties: ["openDirectory", "createDirectory"],
      });
      const destination = picked.filePaths[0];
      if (picked.canceled || destination === undefined) return { kind: "cancelled" };
      const written = await exportWorkspace(services.folder, destination, {
        backupDb: (targetFile) => services.workspace(backupDatabase(targetFile)),
      });
      return { kind: "exported", folder: written };
    }),
  );
}
