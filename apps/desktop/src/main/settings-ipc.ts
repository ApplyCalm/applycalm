// IPC handlers for Settings live sections: providers, Codex setup, confirmed sites, export and
// diagnostics.
import { app, type BrowserWindow, clipboard, dialog, shell } from "electron";
import { realpath } from "node:fs/promises";
import { Effect, type Redacted, Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { backupDatabase } from "@applycalm/core/storage";
import { CHANNELS } from "../shared/bridge.ts";
import { PROVIDER_IDS, ProviderIdSchema } from "../shared/providers.ts";
import {
  ModelSourceSchema,
  type ModelSource,
  type OpenCodeModels,
  parseOpenCodeModels,
  parsePiModels,
  type CodexAccountRef,
  CodexAccountRefSchema,
  type Settings,
} from "../shared/settings.ts";
import {
  type CodexBinaryChoice,
  CodexKeySignInSchema,
  type CodexSignInLinkResult,
  type CodexSignInPage,
  type CodexSignOutResult,
  CodexSignOutSchema,
  type CodexStatus,
  type ExportResult,
  SiteIdSchema,
} from "../shared/settings-info.ts";
import { codexHome, type CodexSessions, homePath, UnusableHome } from "./codex-sessions.ts";
import { accountEnv, accountUse } from "./codex-accounts.ts";
import {
  checkedSignIn,
  homeChangedOverview,
  probeCodexOverview,
  runCodexSignIn,
  runCodexSignOut,
  unavailableOverview,
} from "./codex-settings.ts";
import { type CodexSignIns, openSignInPage } from "./codex-sign-ins.ts";
import { inspectPi } from "@applycalm/harness-bridge/pi/harness";
import { inspectOpenCode } from "@applycalm/harness-bridge/opencode/probe";
import { openCodeInstallation } from "./opencode.ts";
import { handle } from "./ipc.ts";
import { CODEX_DATA_CONTROLS, PROVIDERS } from "./provider-catalog.ts";
import { checkProvider, providerInstalls } from "./provider-check.ts";
import { findTool, piInstallation, type SearchRoots } from "./provider-find.ts";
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
  readonly directModels: { ids?: ReadonlySet<string> };
  readonly piLevels: Map<string, readonly string[]>;
  readonly piKeys: Readonly<Record<string, string>>;
  /** Where providers' tools are looked for: the person's own folders, or a test's. */
  readonly searchRoots: SearchRoots;
  readonly settings: () => Settings;
  /** The one Codex sign-in at a time, which Remove ends too. */
  readonly signIns: CodexSignIns;
  readonly sessions: CodexSessions;
}

/** Codex's environment in `account`'s home, the person's own when null, checked just before use. */
const envOf = (services: SettingsInfoServices, account: CodexAccountRef) =>
  accountEnv(services.data, services.settings(), account, services.codexEnv);

/** The Codex Settings and the runs use: the path the person set, or the one ApplyCalm finds. */
function codexConfig(services: SettingsInfoServices) {
  const current = services.settings();
  const configuredPath = current.codexPath?.trim() || null;
  const selectedModel = current.codexModel?.trim() || null;
  const found = findTool(PROVIDERS.codex, services.searchRoots, configuredPath);
  return { binaryPath: found?.path ?? null, configuredPath, selectedModel };
}

// A failure to open or copy says only that, since its words may hold the link.
const opened = (link: string) =>
  shell.openExternal(link).then(
    () => true,
    () => false,
  );
const copied = (link: string) =>
  clipboard.writeText(link).then(
    () => true,
    () => false,
  );

/** Settings copies the running sign-in's link or opens it again. The page never holds the link. */
function serveCodexSignInLink(window: BrowserWindow, signIns: CodexSignIns): void {
  handle(window, CHANNELS.openCodexSignIn, Schema.Undefined, async () => {
    const link = signIns.link();
    if (link === undefined) return "ended" satisfies CodexSignInLinkResult;
    return (await opened(link)) ? "opened" : ("notOpened" satisfies CodexSignInLinkResult);
  });
  handle(window, CHANNELS.copyCodexSignInLink, Schema.Undefined, async () => {
    const link = signIns.link();
    if (link === undefined) return "ended" satisfies CodexSignInLinkResult;
    return (await copied(link)) ? "copied" : ("notCopied" satisfies CodexSignInLinkResult);
  });
}

function serveCodexSignIn(
  window: BrowserWindow,
  services: SettingsInfoServices,
  overview: (account: CodexAccountRef) => ReturnType<typeof probeCodexOverview>,
): void {
  const { signIns } = services;
  window.once("closed", signIns.close);
  handle(window, CHANNELS.cancelCodexSignIn, Schema.Undefined, signIns.cancel);
  const tell = (page: CodexSignInPage) => {
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.codexSignInPage, page);
  };
  const start = (account: CodexAccountRef, apiKey?: Redacted.Redacted) =>
    signIns.run(account, (signal, offer) =>
      checkedSignIn({
        method: apiKey === undefined ? "chatgpt" : "apiKey",
        env: () => envOf(services, account),
        changed: () => homeChangedOverview(codexConfig(services)),
        clearPage: () => {
          offer(undefined);
          if (apiKey === undefined && !signal.aborted) tell({ account, opened: null });
        },
        signIn: (env) => {
          const openBrowser = (link: string) =>
            openSignInPage(link, {
              signal,
              offer,
              open: opened,
              tell: (wasOpened) => tell({ account, opened: wasOpened }),
            });
          return runCodexSignIn({
            binaryPath: codexConfig(services).binaryPath,
            env,
            runsDir: services.runsDir,
            login:
              apiKey === undefined ? { kind: "chatgpt", openBrowser } : { kind: "apiKey", apiKey },
            signal,
          });
        },
        overview: () => overview(account),
      }),
    );

  handle(window, CHANNELS.signInCodex, CodexAccountRefSchema, (account) => start(account));
  handle(window, CHANNELS.signInCodexKey, CodexKeySignInSchema, ({ account, apiKey }) =>
    start(account, apiKey),
  );
}

async function folderOf(env: Readonly<Record<string, string>>) {
  try {
    return await codexHome(env);
  } catch (error) {
    if (error instanceof UnusableHome) return undefined;
    throw error;
  }
}

async function overviewOf(
  services: SettingsInfoServices,
  account: CodexAccountRef,
  verification?: { signal: AbortSignal; home: string },
) {
  const cfg = codexConfig(services);
  const env = await envOf(services, account);
  if (env === undefined) return homeChangedOverview(cfg);
  const expectedHome = await folderOf(env);
  if (!expectedHome) return unavailableOverview(cfg);
  if (verification && expectedHome !== verification.home) return homeChangedOverview(cfg);
  const checked = await probeCodexOverview({
    expectedHome,
    ...cfg,
    env: expectedHome === homePath(env) ? env : { ...env, CODEX_HOME: expectedHome },
    runsDir: services.runsDir,
    ...(verification ? { signal: verification.signal } : {}),
  });
  const overview =
    account === null
      ? { ...checked, defaultId: services.sessions.defaultId(expectedHome) }
      : checked;
  const named = services.settings().codexAccounts?.filter((item) => item.home !== undefined);
  if (!named?.length) return overview;
  // A broken default folder has no usable login to share with the named account.
  const own = account === null ? expectedHome : await folderOf(services.codexEnv);
  if (own === undefined) return overview;
  const defaultAliases = named.filter((item) => item.home === own).map((item) => item.id);
  return { ...overview, defaultAliases };
}

async function signOutOf(
  services: SettingsInfoServices,
  { account, defaultId }: typeof CodexSignOutSchema.Type,
): Promise<CodexSignOutResult> {
  try {
    return await services.signIns.signOut(async (signal): Promise<CodexSignOutResult> => {
      const cfg = codexConfig(services);
      const env = await envOf(services, account);
      if (env === undefined) return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const home = await codexHome(env);
      if (account === null && services.sessions.defaultId(home) !== defaultId)
        return { kind: "failed", overview: await overviewOf(services, account, { signal, home }) };
      if (account !== null) {
        const expected = accountUse(await realpath(services.data), services.settings(), account);
        if (expected.home !== home)
          return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      }
      const result = await services.sessions.signOut(
        home,
        async (): Promise<CodexSignOutResult> => {
          const confirmed = await runCodexSignOut(
            {
              binaryPath: cfg.binaryPath,
              env: { ...env, CODEX_HOME: home },
              runsDir: services.runsDir,
              signal,
            },
            home,
          );
          if (signal.aborted) return { kind: "failed" };
          // A fresh process checks the saved login without waiting for unrelated model catalogs.
          const checked = await overviewOf(services, account, { signal, home });
          if (checked.state === "homeChanged") return { kind: "homeChanged", overview: checked };
          if (checked.binaryPath !== cfg.binaryPath) return { kind: "failed" };
          const cleared =
            checked.state === "signedOut" ||
            (checked.state === "ready" && checked.accountKind === null);
          if (!confirmed || !cleared) return { kind: "failed", overview: checked };
          return { kind: "signedOut", overview: checked };
        },
      );
      return result === "busy" ? { kind: "busy" } : result;
    });
  } catch {
    // A Codex error can quote account details.
    return { kind: "failed" };
  }
}

function serveCodexSetup(window: BrowserWindow, services: SettingsInfoServices): void {
  const inspecting = oneAtATime();
  const overview = (account: CodexAccountRef) =>
    inspecting.inTurn(() => overviewOf(services, account));
  handle(window, CHANNELS.getCodexOverview, CodexAccountRefSchema, overview);
  handle(window, CHANNELS.signOutCodex, CodexSignOutSchema, (request) =>
    signOutOf(services, request),
  );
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
  serveCodexSignInLink(window, services.signIns);
}

function serveOpenCodeModels(
  window: BrowserWindow,
  services: SettingsInfoServices,
  signal: AbortSignal,
) {
  // Interrupting session/new can leave an empty session with no ID to delete it by.
  const pending = new Map<ModelSource, Promise<OpenCodeModels>>();
  handle(window, CHANNELS.getOpenCodeModels, ModelSourceSchema, async (source) => {
    const reading = pending.get(source);
    if (reading) return reading;
    if (source === "direct") services.directModels.ids = new Set();
    try {
      const setup = openCodeInstallation(services.searchRoots);
      if (!setup) throw new Error("OpenCode is missing");
      const read = Effect.runPromise(inspectOpenCode(setup, services.runsDir, source), {
        signal,
      }).then((models) => parseOpenCodeModels(models));
      pending.set(source, read);
      const models = await read;
      if (source === "direct") services.directModels.ids = new Set(models.map((model) => model.id));
      return models;
    } catch (error) {
      if (source === "direct") delete services.directModels.ids;
      throw error;
    } finally {
      pending.delete(source);
    }
  });
}

/** Serves every provider's check, its vendor's install script and its guide. */
function serveProviders(window: BrowserWindow, services: SettingsInfoServices): void {
  const checking = oneAtATime();
  const { searchRoots, codexEnv } = services;
  // A closed window stops the install it started, with every program its script started.
  const closed = new AbortController();
  window.once("closed", () => closed.abort());
  const installs = providerInstalls(searchRoots, codexEnv, closed.signal);
  let catalog: AbortController | undefined;
  handle(window, CHANNELS.getPiModels, Schema.Undefined, async () => {
    catalog?.abort();
    catalog = new AbortController();
    const setup = piInstallation(PROVIDERS.pi, searchRoots);
    if (!setup) throw new Error("Pi is missing");
    const signal = AbortSignal.any([closed.signal, catalog.signal]);
    const read = inspectPi(setup, services.piKeys, services.runsDir);
    const models = parsePiModels(await Effect.runPromise(read, { signal }));
    signal.throwIfAborted();
    services.piLevels.clear();
    for (const model of models) services.piLevels.set(model.id, model.reasoningEfforts);
    return models;
  });
  serveOpenCodeModels(window, services, closed.signal);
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
  handle(window, CHANNELS.installProvider, ProviderIdSchema, (id) =>
    installs.install(PROVIDERS[id]),
  );
  handle(window, CHANNELS.cancelProviderInstall, ProviderIdSchema, (id) => installs.cancel(id));
  handle(window, CHANNELS.openProviderGuide, ProviderIdSchema, async (id) => {
    await shell.openExternal(PROVIDERS[id].guide);
  });
  handle(window, CHANNELS.openDataControls, Schema.Undefined, async () => {
    await shell.openExternal(CODEX_DATA_CONTROLS);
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
