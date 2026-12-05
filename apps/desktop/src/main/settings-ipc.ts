// IPC handlers for Settings live sections: Codex status, confirmed sites, export, and diagnostics.
import { app, type BrowserWindow, clipboard, dialog } from "electron";
import { Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { backupDatabase } from "@applycalm/core/storage";
import { CHANNELS } from "../shared/bridge.ts";
import { type ExportResult, SiteIdSchema } from "../shared/settings-info.ts";
import { handle } from "./ipc.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { buildDiagnostics, defaultCodexVersion, readCodexStatus } from "./settings-info.ts";
import type { Workspace } from "./workspace.ts";
import { exportWorkspace } from "./workspace-export.ts";

export interface SettingsInfoServices {
  readonly workspace: Workspace;
  readonly folder: string;
  readonly codexEnv: Readonly<Record<string, string>>;
}

/** Serves the Settings page's read-only Codex status, confirmed site list, export, and diagnostics. */
export function serveSettingsInfo(window: BrowserWindow, services: SettingsInfoServices): void {
  const [probing, exporting] = [oneAtATime(), oneAtATime()];
  const probe = () =>
    probing.inTurn(() => readCodexStatus(() => defaultCodexVersion(services.codexEnv)));
  handle(window, CHANNELS.getCodexStatus, Schema.Undefined, probe);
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
