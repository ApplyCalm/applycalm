// The desktop app's main process: one window that shows the interface from the app's own files.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  nativeTheme,
  protocol,
  session,
  shell,
} from "electron";
import type { i18n } from "i18next";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { takePiKeys } from "@applycalm/harness-bridge/pi/harness";
import { parsePlaybooks, type Playbook } from "@applycalm/harness-bridge/playbooks";
import type { FontFile } from "@applycalm/resume-engine/print";
import { CHANNELS } from "../shared/bridge.ts";
import { FillTurnSchema } from "../shared/job.ts";
import type { Language } from "../shared/settings.ts";
import { APP_ADDRESS, isAppAddress, SCHEME, trustDevOrigin } from "./app-address.ts";
import { serveFilesOf } from "./app-files.ts";
import { serveAnswers } from "./answers-ipc.ts";
import { serveApplications } from "./applications-ipc.ts";
import { runIfCommand } from "./command/program.ts";
import { serveBrowser, type ServedBrowser } from "./browser.ts";
import { askedByBrowser } from "./browser-asks.ts";
import { homeHolds } from "./codex-accounts.ts";
import { serveCodexAccounts } from "./codex-accounts-ipc.ts";
import { codexSignIns } from "./codex-sign-ins.ts";
import { runAgent } from "./run-agent.ts";
import { codexChosen, runSettings } from "./run-settings.ts";
import { facesIn } from "./cv-fonts.ts";
import { importFlow } from "./cv-import-flow.ts";
import { serveCvImport } from "./cv-import-ipc.ts";
import { serveCvs } from "./cvs-ipc.ts";
import { devOrigin } from "./dev-run.ts";
import { placeDownloads } from "./downloads.ts";
import { errorLog } from "./error-log.ts";
import { failedToStart } from "./failed-start.ts";
import { formWatches } from "./form-watches.ts";
import { type HeardLimits, hearing } from "./heard-limits.ts";
import type { HeldLines } from "./held-lines.ts";
import { heldJournal } from "./held-journal.ts";
import {
  desktopCodexEnv,
  fakeReplyLog,
  fakeTaskLog,
  fakeTurns,
  importHarness,
} from "./import-harness.ts";
import { handle } from "./ipc.ts";
import { folderAtStart, goOnAtStart } from "./command/at-start.ts";
import { hearJobLinks } from "./job-links.ts";
import { providerAnswers } from "./provider-answers.ts";
import { type ServedLimits, serveLimits } from "./limits-ipc.ts";
import { signedInSince } from "./signed-in-since.ts";
import { startMainI18n } from "./main-i18n.ts";
import { serveDelete } from "./job-delete.ts";
import { serveJobs } from "./job-ipc.ts";
import { type JobRunOptions, type JobRuns, jobRuns } from "./job-run.ts";
import { postingWatch, watchDaily } from "./posting-watch.ts";
import { serveScout } from "./scout-ipc.ts";
import { keepSignIns } from "./kept-sign-ins.ts";
import { keepPrivate } from "./private-folder.ts";
import { needSandbox } from "./sandbox.ts";
import { settleStart } from "./last-quit.ts";
import { serveProfile } from "./profile-ipc.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { cliSetup } from "./cli-catalog.ts";
import { openCodeInstallation } from "./opencode.ts";
import { environmentRoots, piInstallation } from "./provider-find.ts";
import { runsFolder } from "./provider-sign-ins.ts";
import { quitAfter } from "./quit.ts";
import { showMenu } from "./show-menu.ts";
import { serveProviders } from "./helper-catalogs.ts";
import { serveSettings } from "./settings-change-ipc.ts";
import { settingsKeeper } from "./settings-store.ts";
import { startSettings } from "./setup-due.ts";
import { takeOnShow } from "./take-control.ts";
import { type Telling, telling, type TellingOptions } from "./telling.ts";
import { activityCheck, hideSystem, iconByFile, noticesByFile, testRun } from "./test-run.ts";
import { catchUncaught, failOnMoves } from "./uncaught.ts";
import { pageWork } from "./under-way.ts";
import { type AwayOptions, type PhonesAway, servePhonesAway } from "./window-close.ts";
import { windowPlace } from "./window-keep.ts";
import { recoverWindow } from "./window-recovery.ts";
import { SMALLEST } from "./window-place.ts";
import type { ActiveTime } from "./active-time.ts";
import { watchActive } from "./watch-active.ts";
import { openWorkspace, type Workspace } from "./workspace.ts";

const keys = takePiKeys(process.env);
const here = import.meta.dirname;
const [RENDERER, pressReader] = [join(here, "renderer"), join(here, "press-reader.cjs")];
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
// Tests start the app in the background, so it never takes the owner's focus (AGENTS.md rule 1).
const {
  background: inBackground,
  userData,
  fail,
  providerRoot,
  localSites,
  phoneAddresses: addresses,
} = testRun(process.env, APPLYCALM_TEST_BUILD);
// A person's build allows no site of this computer; a test build, its own form servers alone.
allowLocalSites(localSites);
if (userData !== undefined) app.setPath("userData", userData);
if (inBackground && process.platform === "darwin") app.setActivationPolicy("accessory");
// Electron draws a page's alert() and confirm() over whatever the owner does, a link it opens
// brings the owner's browser to the front, and a copy takes the place of what the owner copied.
if (inBackground) hideSystem({ clipboard, dialog, shell }, app.getPath("userData"));
// A dev build keeps its data apart from a person's build, and trusts its own dev server only.
const devPage = devOrigin(process.env, APPLYCALM_DEV_BUILD);
if (devPage !== undefined) {
  app.setPath("userData", `${app.getPath("userData")} Dev`);
  trustDevOrigin(devPage);
}
// The command line tool runs this program for one command, which ends it here (ARCHITECTURE §9).
await runIfCommand(process.argv, { ...process.env, ...keys });
// An error nothing catches goes to a log file in the app's data folder (ARCHITECTURE §9).
const errors = errorLog(join(app.getPath("userData"), "logs", "errors.log"));
const caught = catchUncaught(errors);
const jobLinks = hearJobLinks(process.argv);
// The one Codex sign-in at a time, and what a quit waits for: it, the CV import and the runs.
const signIns = codexSignIns();
// A quit also ends a stop the fake harness holds in a test, which the runs' quit waits for.
const quitting = new AbortController();
const stops: (() => Promise<void>)[] = [async () => quitting.abort(), signIns.quit];
let finishForms: HeldLines["quit"] | undefined;
let phones: PhonesAway | undefined;
let limits: ServedLimits | undefined;
const forTabs = { pressReader, turned: () => phones?.tabsChanged() };
const faces = facesIn(join(here, "fonts"));
// The language of the system's box, should the start fail: the person's, once it is read.
let startLanguage: Language | undefined;

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

function stayOnApp(details: { readonly url: string; readonly preventDefault: () => void }): void {
  if (!isAppAddress(details.url)) details.preventDefault();
}

function lockDown(window: BrowserWindow): void {
  const page = window.webContents;
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  // Every frame, the page's own included, and every redirect stays on the app's address.
  page.on("will-frame-navigate", stayOnApp);
  page.on("will-redirect", stayOnApp);
  page.session.setPermissionRequestHandler((_page, _permission, answer) => answer(false));
  page.session.setPermissionCheckHandler(() => false);
  // The app's page has nothing to download, so a download it starts is cancelled.
  page.session.on("will-download", (event) => event.preventDefault());
}

// A test run never shows its window, so it never covers the owner's work or takes the focus,
// as the owner asked on 2026-12-01. A person's run comes to the front. Maximizing shows a window
// too, so only a shown one maximizes.
function reveal(window: BrowserWindow, maximized = false): void {
  if (inBackground) return;
  if (maximized) window.maximize();
  window.show();
}

/** Brings the window to the front, out of the Dock too, as the person asked for it. */
function toFront(window: BrowserWindow): void {
  phones?.opened();
  if (window.isMinimized()) window.restore();
  reveal(window);
}

async function openWindow(): Promise<BrowserWindow> {
  const place = await windowPlace(join(app.getPath("userData"), "window.json"));
  const window = new BrowserWindow({
    // The smallest size is the page's (DESIGN.md), and Electron adds the frame around it.
    useContentSize: true,
    minWidth: SMALLEST.width,
    minHeight: SMALLEST.height,
    show: false,
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      session: session.defaultSession,
      // The test run's window is never shown, and its page must still draw and run its timers.
      backgroundThrottling: !inBackground,
    },
  });
  lockDown(window);
  place.keep(window);
  window.once("ready-to-show", () => reveal(window, place.maximized));
  jobLinks.serve(window, { toFront: () => toFront(window), failed: caught.actionFailed });
  return window;
}

/**
 * What every run needs, CV import's and a job's: its harness, its folder and the provider, and the
 * `playbooks` the app ships.
 */
async function runSetup(
  playbooks: readonly Playbook[],
  { current: currentSettings, edit: editSettings, ...kept }: ReturnType<typeof settingsKeeper>,
) {
  const data = app.getPath("userData");
  const runs = await runsFolder(data);
  const env = desktopCodexEnv(process.env);
  const userHome = env["HOME"] ?? homedir();
  const roots = environmentRoots(env, process.platform, userHome, providerRoot);
  const { sessions } = signIns;
  const turns = await fakeTurns(process.env, APPLYCALM_TEST_BUILD);
  const place = { data, searchRoots: roots, codexEnv: env, settings: currentSettings };
  return {
    harness: importHarness(turns, env, {
      sessions,
      told: fakeTaskLog(process.env, APPLYCALM_TEST_BUILD),
      heard: fakeReplyLog(process.env, APPLYCALM_TEST_BUILD),
      quitting: quitting.signal,
      homeHolds: (home) => homeHolds(data, currentSettings(), home),
      pi: () => ({ setup: piInstallation(PROVIDERS.pi, roots), keys }),
      openCode: () => openCodeInstallation(roots),
      cli: (id) => cliSetup(id, { searchRoots: roots, codexEnv: env }),
      deletionFailed: caught.deletionFailed,
      codex: () => codexChosen(data, currentSettings(), roots),
    }),
    runs,
    providers: {
      quitting: quitting.signal,
      ...place,
      piKeys: keys,
      directModels: {},
      ...providerAnswers(place, {
        failed: caught.actionFailed,
        quitting: quitting.signal,
        signInChanged: async (...of) => limits?.signInChanged(...of),
      }),
    },
    agentOf: (picked: AgentChoice | undefined) => runAgent(data, currentSettings(), picked),
    signedInSince: signedInSince(env, currentSettings),
    settings: currentSettings,
    editSettings,
    ...kept,
    playbooks,
    ...runSettings(currentSettings),
  };
}

type RunSetup = Awaited<ReturnType<typeof runSetup>> &
  ServedBrowser &
  HeardLimits & {
    readonly held: HeldLines;
    readonly changed: Telling["changed"];
    readonly active: ActiveTime;
    readonly targets: JobRunOptions["targets"];
  };

/** What prints the tailored CV: each CV language's words and the CV faces. */
interface PrintSetup {
  readonly messages: i18n;
  readonly faces: () => Promise<FontFile[]>;
}

/**
 * The runs job links start, on the app's tab, which tell the page when a feed changes, and the
 * watch of their postings, which stops a run whose posting closed (ARCHITECTURE §6.3).
 */
function serveJobRuns(
  window: BrowserWindow,
  workspace: Workspace,
  setup: RunSetup,
  print: PrintSetup,
): JobRuns {
  const folder = join(app.getPath("userData"), "workspace");
  const { changed, playbooks } = setup;
  const checkActivity = APPLYCALM_TEST_BUILD ? activityCheck(userData) : undefined;
  const runs = jobRuns({
    ...setup,
    heldForms: setup.held.formsOf,
    phoneAllowed: async (phone) => phones?.allowed(phone),
    workspace,
    folder,
    tab: setup.tab,
    checkActivity,
    cleanupFailed: caught.cleanupFailed,
    takeFailed: caught.takeFailed,
    underWay: pageWork,
    pageUsed: (application) => void limits?.used(application),
  });
  const files = { workspace, folder, ...print, drawing: join(here, "pdf-page") };
  const watch = postingWatch({ workspace, playbooks, settle: runs.settle, changed });
  const served = { ...setup, runs, watch, workspace, folder, files };
  serveJobs(window, {
    ...served,
    directModels: setup.providers.directModels,
    piLevels: setup.providers.piCatalog.levels,
    cliListed: setup.providers.cliCatalog.listed,
    cliLevels: setup.providers.cliCatalog.levels,
    counted: () => setup.active.kept().catch(caught.actionFailed),
    actionFailed: caught.actionFailed,
  });
  limits = serveLimits(window, { ...served, failed: caught.actionFailed });
  serveDelete(window, { ...served, failed: caught.actionFailed });
  // Electron returns a rejected call to the page without raising the app's error notice.
  const takes = takeOnShow(setup.openJob, runs.takeControl);
  handle(window, CHANNELS.takeControl, FillTurnSchema, (fill) =>
    takes(fill).catch(caught.takeFailed),
  );
  watchDaily(watch);
  serveScout(window, { workspace, start: runs.start, changed });
  return runs;
}

/** What each change tells the page and the person. A hidden test run draws no notification. */
const tellingIn = (
  window: BrowserWindow,
  of: Pick<TellingOptions, "workspace" | "settings" | "text" | "working">,
) =>
  telling(window, {
    ...of,
    toFront: () => toFront(window),
    failed: caught.actionFailed,
    phonesOn: () => phones?.on() ?? false,
    also: (application) => {
      phones?.jobChanged(application);
      void limits?.look();
    },
    draw: inBackground ? noticesByFile(app.getPath("userData")) : undefined,
  });

/** Phone access, with the window that can close while it is on. */
const phonesIn = (
  window: BrowserWindow,
  of: Omit<AwayOptions, "addresses" | "files" | "icon" | "toFront">,
) =>
  servePhonesAway(window, {
    ...of,
    addresses,
    files: here,
    icon: inBackground ? iconByFile(app.getPath("userData")) : undefined,
    toFront: () => toFront(window),
  });

/** The saved settings, once this system and this build may open the data folder. */
async function readAtStart() {
  const { platform } = process;
  // Beside the workspace, the data folder holds the settings, the tab's sign-ins and the runs.
  keepPrivate(app.getPath("userData"));
  const file = join(app.getPath("userData"), "settings.json");
  const loaded = await startSettings(file, app.getPreferredSystemLanguages());
  // Read first, so the box of a start refused below is in the person's language.
  startLanguage = loaded.settings.language;
  needSandbox({ platform, switchedOff: app.commandLine.hasSwitch("no-sandbox") });
  keepSignIns(app.getPath("userData"), { platform, encrypts: APPLYCALM_ENCRYPTS_COOKIES });
  return { loaded, settings: settingsKeeper(file, loaded.settings) };
}

async function start(): Promise<void> {
  if (fail === "start") throw new Error("A made-up failure as the app starts");
  const { loaded, settings } = await readAtStart();
  nativeTheme.themeSource = settings.current().appearance;
  const text = await startMainI18n(settings.current().language);
  showMenu(text);
  protocol.handle(SCHEME, serveFilesOf(RENDERER, CONTENT_SECURITY_POLICY));
  // The build writes the playbooks beside the main process. One that is missing or broken stops
  // the app before its window opens, as a missing CV face stops a print.
  const playbooks = parsePlaybooks(await readFile(join(here, "playbooks.json"), "utf8"));
  const window = await openWindow();
  caught.serve(window);
  if (fail === "moves") failOnMoves(window.webContents);
  const folder = await folderAtStart(app.getPath("userData"), caught.restoreUndone);
  const workspace = openWorkspace(folder);
  // The tab is made before the runs are served, so a download asks them which application used it.
  let runs: JobRuns | undefined;
  const working = () => runs?.anyWorking() ?? false;
  const tell = tellingIn(window, { workspace, settings: settings.current, text, working });
  const { changed } = tell;
  const downloads = placeDownloads({
    workspace,
    folder,
    tabUser: (tabId) => runs?.tabUser(tabId),
    changed,
    underWay: pageWork,
  });
  const last = { workspace, folder, journal: heldJournal(folder), failed: caught.actionFailed };
  const told = { ...last, changed, settings: settings.current };
  const { held, watches } = formWatches(told, () => runs);
  const asks = await askedByBrowser({ ...last, window, settings, text }, () => runs, caught);
  const browser = serveBrowser(window, workspace, { ...forTabs, downloads, ...watches, ...asks });
  serveSettings(window, loaded, settings, { text, browser, tell });
  serveProfile(window, last);
  const setup = { ...hearing(await runSetup(playbooks, settings)), ...browser, held, changed };
  serveCodexAccounts(window, setup.providers, settings, signIns);
  const imports = importFlow({ ...setup, workspace, folder });
  serveCvImport(window, text, imports);
  serveCvs(window, { workspace, folder, messages: text, faces, failed: caught.actionFailed });
  serveApplications(window, workspace, folder, { changed, rested: () => void limits?.look() });
  serveAnswers(window, workspace);
  const going = await settleStart(last, tell, settings.current);
  const { endVendors, targets } = serveProviders(window, {
    ...last,
    runsDir: setup.runs,
    deletionFailed: () => caught.deletionFailed("openCodeCleanupModels"),
    ...setup.providers,
    settings: () => settings.current(),
    editSettings: settings.edit,
    signIns,
    siteTakenBack: async () => runs?.siteTakenBack(),
  });
  const active = watchActive(window, { ...last, background: inBackground });
  runs = serveJobRuns(window, workspace, { ...setup, targets, active }, { messages: text, faces });
  // A phone can call as soon as this listens, so what its calls run is served before it.
  phones = phonesIn(window, { ...last, settings, text, browser, runs, turned: tell.phonesTurned });
  stops.push(imports.quit, runs.quit, endVendors, active.leaves, phones.quit);
  finishForms = held.quit;
  await window.loadURL(`${devPage ?? APP_ADDRESS}/index.html`);
  // A page that crashes before this is a start that failed, which says so itself.
  recoverWindow(window, text, caught.windowCrashed);
  void Promise.all([tell.started(), limits?.start()]);
  goOnAtStart(runs, going, caught.actionFailed);
}

quitAfter(stops, (stopping) => finishForms?.(stopping) ?? stopping);
app.on("window-all-closed", () => app.quit());
// A second copy on the same data folder would write over this copy's settings, so it quits
// before it starts, as T3 Code's does. The first copy comes to the front instead.
if (app.requestSingleInstanceLock()) {
  // A top-level await of whenReady() hangs an ES module main file, so chain it.
  void app
    .whenReady()
    .then(start)
    .catch(async (cause: unknown) => {
      try {
        await failedToStart(cause, { errors, language: startLanguage, hidden: inBackground });
      } finally {
        app.exit(1);
      }
    });
} else {
  app.quit();
}
