import { app, type BrowserWindow, clipboard, dialog, shell } from "electron";
import { type Redacted, Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { backupDatabase } from "@applycalm/core/storage";
import { CHANNELS } from "../shared/bridge.ts";
import {
  PROVIDER_IDS,
  ProviderIdSchema,
  type ProvidersOverview,
  type ReturnScan,
  ReturnScanSchema,
} from "../shared/providers.ts";
import {
  OpenCodeReadSchema,
  type CodexAccountRef,
  CodexAccountRefSchema,
  type Settings,
} from "../shared/settings.ts";
import {
  type CodexBinaryChoice,
  CodexKeySignInSchema,
  CodexLoginTargetSchema,
  type CodexSignInLinkResult,
  type CodexSignInPage,
  type CodexSignOutResult,
  type CodexStatus,
  type ExportResult,
  SiteIdSchema,
} from "../shared/settings-info.ts";
import { folderOf, homePath } from "./codex-sessions.ts";
import { accountEnv, defaultAliases, ownFolderHolds } from "./codex-accounts.ts";
import {
  checkAccount,
  checkedSignIn,
  homeChangedOverview,
  probeCodexOverview,
  runCodexSignIn,
  runCodexSignOut,
  noFolderOverview,
  unavailableOverview,
} from "./codex-settings.ts";
import { type CodexSignIns, openSignInPage } from "./codex-sign-ins.ts";
import type { PiCatalog } from "./pi-catalog.ts";
import { openCodeReads } from "./opencode.ts";
import { handle } from "./ipc.ts";
import { CODEX_DATA_CONTROLS, PROVIDERS } from "./provider-catalog.ts";
import { checkProvider, providerInstalls } from "./provider-check.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { buildDiagnostics, defaultCodexVersion, readCodexStatus } from "./settings-info.ts";
import type { Workspace } from "./workspace.ts";
import { exportWorkspace } from "./workspace-export.ts";

export interface SettingsInfoServices {
  readonly quitting: AbortSignal;
  readonly workspace: Workspace;
  readonly folder: string;
  /** ApplyCalm's data folder, which holds the Codex accounts' folders. */
  readonly data: string;
  readonly runsDir: string;
  readonly deletionFailed: () => void;
  readonly codexEnv: Readonly<Record<string, string>>;
  readonly directModels: { ids?: ReadonlySet<string> };
  readonly piCatalog: PiCatalog;
  readonly piKeys: Readonly<Record<string, string>>;
  /** Where providers' tools are looked for: the person's own folders, or a test's. */
  readonly searchRoots: SearchRoots;
  readonly settings: () => Settings;
  /** The one Codex sign-in at a time, which Remove ends too. */
  readonly signIns: CodexSignIns;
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

async function loginEnv(
  services: SettingsInfoServices,
  { account, defaultId }: typeof CodexLoginTargetSchema.Type,
  signal: AbortSignal,
) {
  const env = await envOf(services, account);
  if (!env) return undefined;
  const matches = (home: string) => services.signIns.sessions.defaultId(home) === defaultId;
  const home = (await folderOf(env, (path) => account === null && !signal.aborted && matches(path)))
    ?.home;
  if (!home) return account === null ? ("unavailable" as const) : undefined;
  if (account === null && !matches(home)) return undefined;
  if (account !== null && env["CODEX_HOME"] !== home) return undefined;
  return { ...env, CODEX_HOME: home };
}

function serveCodexSignIn(
  window: BrowserWindow,
  services: SettingsInfoServices,
  overview: (account: CodexAccountRef, home: string) => ReturnType<typeof probeCodexOverview>,
): void {
  const { signIns } = services;
  window.once("closed", signIns.close);
  handle(window, CHANNELS.cancelCodexSignIn, Schema.Undefined, signIns.cancel);
  const tell = (page: CodexSignInPage) => {
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.codexSignInPage, page);
  };
  const start = (target: typeof CodexLoginTargetSchema.Type, apiKey?: Redacted.Redacted) => {
    const { account } = target;
    return signIns.run(account, (signal, offer) =>
      checkedSignIn({
        sessions: signIns.sessions,
        method: apiKey === undefined ? "chatgpt" : "apiKey",
        signal,
        env: () => loginEnv(services, target, signal),
        changed: () => homeChangedOverview(codexConfig(services)),
        recheck:
          account !== null
            ? undefined
            : () => {
                tell({ account, opened: null });
                return overviewOf(services, account, { signal });
              },
        clearPage: () => {
          offer(undefined);
          if (apiKey === undefined && !signal.aborted) tell({ account, opened: null });
        },
        signIn: (env, onRequest) => {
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
              apiKey === undefined
                ? { kind: "chatgpt", openBrowser }
                : { kind: "apiKey", apiKey, onRequest },
            signal,
          });
        },
        overview: (home) => overview(account, home),
      }),
    );
  };
  handle(window, CHANNELS.signInCodex, CodexLoginTargetSchema, (target) => start(target));
  handle(window, CHANNELS.signInCodexKey, CodexKeySignInSchema, ({ apiKey, ...target }) =>
    start(target, apiKey),
  );
}

async function overviewOf(
  services: SettingsInfoServices,
  account: CodexAccountRef,
  verification?: { signal?: AbortSignal; home?: string | undefined },
) {
  const cfg = codexConfig(services);
  const env = await envOf(services, account);
  const folder = env && (await folderOf(env));
  const held = await ownFolderHolds(services.data, services.settings(), account);
  if (!env || !folder || !held) return noFolderOverview(cfg, account, held);
  const unavailable = account === null ? unavailableOverview : homeChangedOverview;
  if (verification?.home && folder.home !== verification.home) return unavailable(cfg);
  if (account !== null && env["CODEX_HOME"] !== folder.home) return homeChangedOverview(cfg);
  const homeStillMatches = async () => {
    if (account !== null) return (await envOf(services, account))?.["CODEX_HOME"] === folder.home;
    const current = await folderOf(env);
    return current?.home === folder.home && current.missing === folder.missing;
  };
  const { CODEX_HOME: _home, ...profile } = env;
  const checked = await checkAccount(services.signIns.sessions, folder.home, account, {
    // Codex reports the profile path without resolving links when it chooses the default itself.
    expectedHome: folder.missing ? homePath(env) : folder.home,
    homeStillMatches,
    ...cfg,
    env: folder.missing ? profile : { ...env, CODEX_HOME: folder.home },
    runsDir: services.runsDir,
    signal: verification?.signal ?? services.quitting,
  });
  if (!checked || checked.state === "homeChanged" || !(await homeStillMatches()))
    return verification?.home ? unavailable(cfg) : homeChangedOverview(cfg);
  const id = account === null ? services.signIns.sessions.defaultId(folder.home) : undefined;
  const overview = id === undefined ? checked : { ...checked, defaultId: id };
  if (!services.settings().codexAccounts?.length) return overview;
  // A broken default folder has no usable login to share with an account.
  const own = account === null ? folder.home : (await folderOf(services.codexEnv))?.home;
  if (own === undefined) return overview;
  const aliases = await defaultAliases(services.data, services.settings(), own);
  return { ...overview, defaultAliases: aliases };
}

async function signOutOf(
  services: SettingsInfoServices,
  { account, defaultId }: typeof CodexLoginTargetSchema.Type,
): Promise<CodexSignOutResult> {
  try {
    return await services.signIns.signOut(async (signal): Promise<CodexSignOutResult> => {
      const cfg = codexConfig(services);
      const env = await envOf(services, account);
      if (env === undefined) return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const folder = await folderOf(env);
      if (!folder || folder.missing)
        return account === null
          ? { kind: "failed", overview: folder ? unavailableOverview(cfg) : noFolderOverview(cfg) }
          : { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const home = folder.home;
      if (account === null && services.signIns.sessions.defaultId(home) !== defaultId)
        return { kind: "failed", overview: await overviewOf(services, account, { signal, home }) };
      if (account !== null && env["CODEX_HOME"] !== home)
        return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const result = await services.signIns.sessions.signOut(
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
          if (account === null && checked.state === "error" && !checked.defaultId) {
            const current = await overviewOf(services, account);
            return { kind: "failed", overview: current.signedIn ? current : checked };
          }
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
  const { inspecting } = services.signIns;
  const overview = (account: CodexAccountRef, home?: string) =>
    inspecting.inTurn(() => overviewOf(services, account, { home }));
  handle(window, CHANNELS.getCodexOverview, CodexAccountRefSchema, overview);
  handle(window, CHANNELS.signOutCodex, CodexLoginTargetSchema, (request) =>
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

function providerScans(services: SettingsInfoServices, closed: AbortSignal) {
  const checking = oneAtATime();
  const { searchRoots, codexEnv } = services;
  const others = PROVIDER_IDS.filter((id) => id !== "codex" && id !== "pi");
  const queued = new Map<ReturnScan, Promise<ProvidersOverview>>();
  return (only: ReturnScan | undefined) => {
    const waiting = only && queued.get(only);
    if (waiting) return waiting;
    const scan = checking.inTurn(async () => {
      if (only && queued.get(only) === scan) queued.delete(only);
      closed.throwIfAborted();
      const configured = only ? null : codexConfig(services).configuredPath;
      const ids = only === "others" ? others : only ? [only] : PROVIDER_IDS;
      const providers = await Promise.all(
        ids.map((id) =>
          checkProvider(PROVIDERS[id], searchRoots, codexEnv, id === "codex" ? configured : null),
        ),
      );
      return { providers, checkedAt: new Date().toISOString() };
    });
    // Returns can share a scan until it starts reading the installation.
    if (only) queued.set(only, scan);
    else queued.clear();
    return scan;
  };
}

function serveProviders(window: BrowserWindow, services: SettingsInfoServices): void {
  const { searchRoots, codexEnv } = services;
  // A closed window stops the install it started, with every program its script started.
  const closed = new AbortController();
  window.once("closed", () => closed.abort());
  const installs = providerInstalls(searchRoots, codexEnv, closed.signal);
  const scan = providerScans(services, closed.signal);
  const { piCatalog } = services;
  const mode = Schema.UndefinedOr(Schema.Literals(["refresh", "retire"]));
  handle(window, CHANNELS.getPiModels, mode, (request) =>
    piCatalog.read(services, closed.signal, request),
  );
  const models = openCodeReads(services, closed.signal);
  const request = Schema.Union([OpenCodeReadSchema, Schema.Literal("retire")]);
  handle(window, CHANNELS.getOpenCodeModels, request, (source) => {
    if (source !== "retire") return models.read(source);
    models.invalidate();
    return [];
  });
  window.webContents.on("did-start-navigation", (event) => {
    if (!event.isMainFrame || event.isSameDocument) return;
    piCatalog.retire();
    models.invalidate("navigation");
  });
  handle(window, CHANNELS.getProviders, Schema.UndefinedOr(ReturnScanSchema), (only) => {
    if (!only) models.invalidate();
    if (only !== "others") piCatalog.retire();
    return scan(only);
  });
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
