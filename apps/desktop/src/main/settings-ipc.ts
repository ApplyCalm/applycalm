// IPC handlers for Settings live sections: Codex setup, confirmed sites, export, and diagnostics.
import { app, type BrowserWindow, clipboard, dialog, shell } from "electron";
import { Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { backupDatabase } from "@applycalm/core/storage";
import { CHANNELS } from "../shared/bridge.ts";
import type { Settings } from "../shared/settings.ts";
import {
  type CodexBinaryChoice,
  type CodexInstallResult,
  type CodexSignInResult,
  type ExportResult,
  SiteIdSchema,
} from "../shared/settings-info.ts";
import {
  CODEX_INSTALL_GUIDE_URL,
  installManagedCodex,
  probeCodexOverview,
  runCodexSignIn,
} from "./codex-settings.ts";
import { handle } from "./ipc.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { buildDiagnostics, defaultCodexVersion, readCodexStatus } from "./settings-info.ts";
import type { Workspace } from "./workspace.ts";
import { exportWorkspace } from "./workspace-export.ts";

export interface SettingsInfoServices {
  readonly workspace: Workspace;
  readonly folder: string;
  readonly userData: string;
  readonly runsDir: string;
  readonly codexEnv: Readonly<Record<string, string>>;
  readonly settings: () => Settings;
}

function codexConfig(services: SettingsInfoServices) {
  const current = services.settings();
  const configuredPath = current.codexPath?.trim() || null;
  const selectedModel = current.codexModel?.trim() || null;
  return { program: configuredPath ?? "codex", configuredPath, selectedModel };
}

function serveCodexSignIn(
  window: BrowserWindow,
  services: SettingsInfoServices,
  overview: () => ReturnType<typeof probeCodexOverview>,
): void {
  let activeLogin: AbortController | undefined;
  window.once("closed", () => activeLogin?.abort());
  handle(window, CHANNELS.cancelCodexSignIn, Schema.Undefined, () => {
    activeLogin?.abort();
  });
  handle(window, CHANNELS.signInCodex, Schema.Undefined, async (): Promise<CodexSignInResult> => {
    activeLogin?.abort();
    const controller = new AbortController();
    activeLogin = controller;
    try {
      const outcome = await runCodexSignIn({
        program: codexConfig(services).program,
        env: services.codexEnv,
        runsDir: services.runsDir,
        openBrowser: (url) => shell.openExternal(url),
        signal: controller.signal,
      });
      if (outcome !== "signedIn") return { kind: outcome };
      return { kind: "signedIn", overview: await overview() };
    } finally {
      if (activeLogin === controller) activeLogin = undefined;
    }
  });
}

function serveCodexSetup(window: BrowserWindow, services: SettingsInfoServices): void {
  const [inspecting, installing] = [oneAtATime(), oneAtATime()];
  const overview = () =>
    inspecting.inTurn(() => {
      const cfg = codexConfig(services);
      return probeCodexOverview({ ...cfg, env: services.codexEnv, runsDir: services.runsDir });
    });

  handle(window, CHANNELS.getCodexOverview, Schema.Undefined, overview);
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
  handle(window, CHANNELS.openCodexInstallGuide, Schema.Undefined, async () => {
    await shell.openExternal(CODEX_INSTALL_GUIDE_URL);
  });
  handle(window, CHANNELS.installCodex, Schema.Undefined, (): Promise<CodexInstallResult> =>
    installing.inTurn(async (): Promise<CodexInstallResult> => {
      const result = await installManagedCodex({
        userData: services.userData,
        env: services.codexEnv,
      });
      if (result.kind !== "installed") return result;
      return { kind: "installed", binaryPath: result.binaryPath, overview: await overview() };
    }),
  );
  serveCodexSignIn(window, services, overview);
}

/** Serves the Settings page's Codex setup, confirmed site list, export, and diagnostics. */
export function serveSettingsInfo(window: BrowserWindow, services: SettingsInfoServices): void {
  const [probing, exporting] = [oneAtATime(), oneAtATime()];
  const probe = () =>
    probing.inTurn(() =>
      readCodexStatus(() => defaultCodexVersion(services.codexEnv, codexConfig(services).program)),
    );
  handle(window, CHANNELS.getCodexStatus, Schema.Undefined, probe);
  serveCodexSetup(window, services);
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
