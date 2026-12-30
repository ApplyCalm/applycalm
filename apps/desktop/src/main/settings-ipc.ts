import { type BrowserWindow, clipboard, dialog, shell } from "electron";
import { type Redacted, Schema } from "effect";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { CHANNELS } from "../shared/bridge.ts";
import {
  PROVIDER_IDS,
  type ProviderId,
  ProviderIdSchema,
  type ProvidersOverview,
  type ReturnScan,
  ReturnScanSchema,
  type ToolKey,
} from "../shared/providers.ts";
import {
  CliReadSchema,
  OpenCodeReadSchema,
  PiReadSchema,
  type CodexAccountRef,
  CodexAccountRefSchema,
  type Settings,
} from "../shared/settings.ts";
import { setupsOf } from "../shared/setups.ts";
import {
  type CodexBinaryChoice,
  CodexKeySignInSchema,
  CodexLoginTargetSchema,
  type CodexSignInLinkResult,
  type CodexSignInPage,
  type CodexStatus,
  type ExportResult,
  SiteIdSchema,
} from "../shared/settings-info.ts";
import { codexConfig, envOf, overviewOf, signOutOf, startOf } from "./codex-overview.ts";
import { folderOf, forgetDetails } from "./codex-sessions.ts";
import {
  checkedSignIn,
  homeChangedOverview,
  probeCodexOverview,
  runCodexSignIn,
} from "./codex-settings.ts";
import { type CodexSignIns, openSignInPage } from "./codex-sign-ins.ts";
import type { PiCatalog } from "./pi-catalog.ts";
import { codexEntry, forgetUnreadable, signOutTold, toolTold } from "./known-entries.ts";
import { serveKnownProviders } from "./known-ipc.ts";
import type { KnownStore } from "./known-providers.ts";
import type { CliCatalogs } from "./cli-catalog.ts";
import { openCodeReads } from "./opencode.ts";
import { handle } from "./ipc.ts";
import { copied, opened } from "./open-link.ts";
import type { OwnTools } from "./own-tools.ts";
import { serveSetups } from "./setups-ipc.ts";
import { serveToolSetups } from "./tool-setup-ipc.ts";
import type { ToolSecrets } from "./tool-secrets.ts";
import { CODEX_DATA_CONTROLS, PROVIDERS } from "./provider-catalog.ts";
import { checkProvider, providerInstalls, savedTool } from "./provider-check.ts";
import { serveProviderSignIns } from "./provider-sign-in-ipc.ts";
import type { SearchRoots } from "./provider-find.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { buildDiagnostics, defaultCodexVersion, readCodexStatus } from "./settings-info.ts";
import { systemFacts } from "./system-facts.ts";
import type { Workspace } from "./workspace.ts";
import { exportMarked } from "./workspace-export.ts";
import { serveBackup } from "./backup-ipc.ts";

export interface SettingsInfoServices {
  readonly quitting: AbortSignal;
  readonly workspace: Workspace;
  readonly folder: string;
  /** ApplyCalm's data folder, which holds the Codex accounts' folders. */
  readonly data: string;
  readonly runsDir: string;
  readonly deletionFailed: () => void;
  /** Reports what failed beside an action that was done, such as a draft an export left. */
  readonly failed: (error: unknown) => void;
  /** What the person set for each tool, over the computer's own environment. */
  readonly tools: OwnTools;
  readonly secrets: ToolSecrets;
  /** The environment a vendor's install script starts from. */
  readonly installEnv: Readonly<Record<string, string>>;
  readonly directModels: Map<ToolKey, ReadonlyMap<string, readonly string[] | undefined>>;
  readonly piCatalog: PiCatalog;
  readonly cliCatalog: CliCatalogs;
  /** The last answer of each check, for the page's first frame. */
  readonly known: KnownStore;
  readonly piKeys: Readonly<Record<string, string>>;
  /** Where providers' tools are looked for: the person's own folders, or a test's. */
  readonly searchRoots: SearchRoots;
  readonly settings: () => Settings;
  readonly editSettings: SettingsKeeper["edit"];
  /** The one Codex sign-in at a time, which Remove ends too. */
  readonly signIns: CodexSignIns;
  readonly signInChanged: SignInChanged;
  /** The person took a confirmed site back, so no run on it goes on with their own setup's requests. */
  readonly siteTakenBack: () => Promise<void>;
}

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
  // Pressing Sign in leaves the field typed in last, which saves it.
  await services.tools.saving.idle();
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

/** Signs in, and tells what follows the sign-in of `account` that another one may stand there now. */
async function signInTold(
  { signInChanged }: SettingsInfoServices,
  account: CodexAccountRef,
  options: Parameters<typeof runCodexSignIn>[0],
): ReturnType<typeof runCodexSignIn> {
  const outcome = await runCodexSignIn(options);
  // Codex may have kept a key though the call failed.
  if (outcome === "signedIn" || options.login.kind === "apiKey")
    await signInChanged("codex", account);
  return outcome;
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
        // The next sign-in may be another person's, so none starts while an old yes stands.
        forget: () => forgetDetails(services, account),
        env: () => loginEnv(services, target, signal),
        changed: () => homeChangedOverview(codexConfig(services, account)),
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
          return signInTold(services, account, {
            ...startOf(services, account),
            env,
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

function serveCodexSetup(window: BrowserWindow, services: SettingsInfoServices): void {
  const { inspecting } = services.signIns;
  const overview = (account: CodexAccountRef, home?: string) =>
    inspecting.inTurn(async () => {
      const told = services.known.asking("codex", account);
      const found = await overviewOf(services, account, { home });
      told(codexEntry(account, found));
      return found;
    });
  handle(window, CHANNELS.getCodexOverview, CodexAccountRefSchema, (account) => overview(account));
  handle(window, CHANNELS.signOutCodex, CodexLoginTargetSchema, (request) =>
    signOutTold(services.known, request.account, () => signOutOf(services, request)),
  );
  handle(
    window,
    CHANNELS.chooseCodexBinary,
    Schema.Undefined,
    async (): Promise<CodexBinaryChoice> => {
      // Many tools are in a hidden folder, such as ~/.local/bin.
      const picked = await dialog.showOpenDialog(window, {
        properties: ["openFile", "showHiddenFiles"],
      });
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
  const { searchRoots, installEnv, tools, known } = services;
  const check = async (id: ProviderId, account: string | null = null) => {
    const tell = toolTold(known, id, account);
    const now = tools.now().for(account);
    const env = id === "codex" ? now.placed(id) : installEnv;
    const found = await checkProvider(PROVIDERS[id], searchRoots, env, savedTool(now, id));
    const overview = account === null ? found : { ...found, account };
    // Codex's own check says what is left of its answers.
    if (id !== "codex") forgetUnreadable(known, now, id, account ?? id);
    // Each row of the page changes as its own check ends, and waits for no other.
    tell(overview);
    return overview;
  };
  /** The checks of the setups the person added. Those of Codex are its accounts, checked apart. */
  const added = (id: ProviderId) =>
    id === "codex" ? [] : setupsOf(services.settings(), id).map((setup) => check(id, setup.id));
  const others = PROVIDER_IDS.filter((id) => id !== "codex" && id !== "pi");
  const queued = new Map<ReturnScan, Promise<ProvidersOverview>>();
  return (only: ReturnScan | undefined) => {
    const waiting = only && queued.get(only);
    if (waiting) return waiting;
    const scan = checking.inTurn(async () => {
      if (only && queued.get(only) === scan) queued.delete(only);
      closed.throwIfAborted();
      const ids = only === "others" ? others : only ? [only] : PROVIDER_IDS;
      const providers = await Promise.all(ids.flatMap((id) => [check(id), ...added(id)]));
      return { providers, checkedAt: new Date().toISOString() };
    });
    // Returns can share a scan until it starts reading the installation.
    if (only) queued.set(only, scan);
    else queued.clear();
    return scan;
  };
}

function serveProviders(window: BrowserWindow, services: SettingsInfoServices) {
  const { searchRoots, installEnv } = services;
  serveKnownProviders(window, services.known);
  serveToolSetups(window, services);
  // A closed window stops the install it started, with every program its script started.
  const closed = new AbortController();
  window.once("closed", () => closed.abort());
  const installs = providerInstalls(searchRoots, installEnv, closed.signal);
  const scan = providerScans(services, closed.signal);
  const { piCatalog } = services;
  const piRequest = Schema.UndefinedOr(Schema.Union([PiReadSchema, Schema.Literal("retire")]));
  handle(window, CHANNELS.getPiModels, piRequest, (ask) =>
    piCatalog.read(services, closed.signal, ask),
  );
  const models = openCodeReads(services, closed.signal);
  const request = Schema.Union([OpenCodeReadSchema, Schema.Literal("retire")]);
  handle(window, CHANNELS.getOpenCodeModels, request, (source) => {
    if (source !== "retire") return models.read(source);
    models.invalidate();
    return [];
  });
  const { cliCatalog } = services;
  handle(window, CHANNELS.getCliProviders, Schema.Undefined, () =>
    cliCatalog.found(services, services.settings()),
  );
  handle(window, CHANNELS.getCliModels, CliReadSchema, (ask) =>
    cliCatalog.read(services, closed.signal, ask),
  );
  window.webContents.on("did-start-navigation", (event) => {
    if (!event.isMainFrame || event.isSameDocument) return;
    piCatalog.retire();
    models.invalidate("navigation");
  });
  handle(window, CHANNELS.getProviders, Schema.UndefinedOr(ReturnScanSchema), (only) => {
    if (!only) models.invalidate();
    if (only !== "others") piCatalog.renew();
    return scan(only);
  });
  handle(window, CHANNELS.installProvider, ProviderIdSchema, async (id) => {
    const result = await installs.install(PROVIDERS[id]);
    if (result.kind === "installed") toolTold(services.known, id)(result.overview);
    return result;
  });
  handle(window, CHANNELS.cancelProviderInstall, ProviderIdSchema, (id) => installs.cancel(id));
  handle(window, CHANNELS.openProviderGuide, ProviderIdSchema, async (id) => {
    await shell.openExternal(PROVIDERS[id].guide);
  });
  handle(window, CHANNELS.openDataControls, Schema.Undefined, async () => {
    await shell.openExternal(CODEX_DATA_CONTROLS);
  });
  const { quit, cancel } = serveProviderSignIns(window, services);
  serveSetups(window, services, cancel);
  return quit;
}

/**
 * Serves the Settings page's Codex setup, confirmed site list, export, and diagnostics. Answers how
 * the app's quit ends the providers' sign-ins and sign-outs.
 */
export function serveSettingsInfo(window: BrowserWindow, services: SettingsInfoServices) {
  const [probing, exporting] = [oneAtATime(), oneAtATime()];
  const probe = () =>
    probing.inTurn(async (): Promise<CodexStatus> => {
      const found = codexConfig(services, null).binaryPath;
      if (found === null) return { kind: "missing" };
      return readCodexStatus(async () => defaultCodexVersion(services.tools.codexEnv(), found));
    });
  handle(window, CHANNELS.getCodexStatus, Schema.Undefined, probe);
  serveCodexSetup(window, services);
  const quit = serveProviders(window, services);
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
    services.workspace(revokeConfirmedSite(Number(id))).then(services.siteTakenBack),
  );
  handle(window, CHANNELS.copyDiagnostics, Schema.Undefined, async () => {
    const codex = await probe();
    const text = buildDiagnostics({ ...systemFacts(), codex });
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
      return { kind: "exported", folder: await exportMarked(services, destination) };
    }),
  );
  serveBackup(window, services.data, exporting);
  return quit;
}
