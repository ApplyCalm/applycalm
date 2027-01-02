// A start that failed leaves no window, and the person has just opened the app, so the system's box
// says why and names the log file before the app quits (ARCHITECTURE §9). On a workspace that is
// damaged or from a newer build, the box also restores a copy, as Settings does. In place of a
// damaged one the person can start with an empty one too.
import { app, BrowserWindow, dialog } from "electron";
import type { i18n } from "i18next";
import { firstSupportedLanguage, type Language } from "../shared/settings.ts";
import { damagedAside, moveDamagedAside } from "./empty-start.ts";
import { described, type errorLog } from "./error-log.ts";
import { startMainI18n } from "./main-i18n.ts";
import { startAgain } from "./start-again.ts";
import {
  emptyStartWords,
  notMovedWords,
  startFailureWords,
  stoppedBefore,
  type WayOut,
  workspaceTroubleWords,
} from "./start-failure.ts";
import { stamp, stampedAt } from "./workspace-export.ts";
import {
  asideOf,
  type Backup,
  BackupRefused,
  isRestoreTried,
  readBackup,
  stageBackup,
  workspaceTrouble,
} from "./workspace-restore.ts";

interface FailedStart {
  readonly errors: ReturnType<typeof errorLog>;
  /** The person's language, once the start read it. */
  readonly language: Language | undefined;
  /** Whether a test runs the app, which shows no box of the system. */
  readonly hidden: boolean;
}

/** Shows a box and gives the place of the button pressed, or -1 for a box closed with none. */
async function ask(
  message: string,
  detail: string,
  buttons: readonly string[],
  defaultId = 0,
): Promise<number> {
  const last = buttons.length - 1;
  const { response } = await dialog.showMessageBox({
    type: "warning",
    message,
    detail,
    buttons: [...buttons],
    defaultId,
    // On macOS a button that is the default and Cancel too answers to Escape alone, not to Return.
    cancelId: defaultId === last ? -1 : last,
    noLink: true,
  });
  return response;
}

/** What the person reads of `backup` before it takes the place of the workspace, kept at `aside`. */
function copyWords(text: i18n, backup: Backup, aside: string): string {
  const { language } = text;
  const count = (value: number) => new Intl.NumberFormat(language).format(value);
  const made = stampedAt(backup.folder);
  const style = { dateStyle: "medium", timeStyle: "short" } as const;
  const when = made && new Intl.DateTimeFormat(language, style).format(made);
  const applications = count(backup.applications);
  return [
    `${text.t("settings.data.restoreFrom")}\n${backup.folder}`,
    ...(when ? [text.t("settings.data.restoreMade", { when })] : []),
    text.t("settings.data.restoreHolds", { applications }),
    ...(backup.missing > 0
      ? [text.t("settings.data.restoreMissing", { missing: count(backup.missing) })]
      : []),
    text.t("settings.data.restoreReplaces"),
    `${text.t("errors.startKept")}\n${aside}`,
  ].join("\n\n");
}

/** Lets the person pick a copy, and gives whether the next start is to use one. */
async function restoredCopy(data: string, text: i18n): Promise<boolean> {
  const picked = await dialog.showOpenDialog({
    properties: ["openDirectory", "showHiddenFiles"],
  });
  const source = picked.filePaths[0];
  if (picked.canceled || source === undefined) return false;
  const backup = await readBackup(data, source);
  const time = stamp(new Date());
  const words = copyWords(text, backup, asideOf(data, time));
  const buttons = [text.t("settings.data.restoreConfirm"), text.t("settings.data.restoreCancel")];
  if ((await ask(text.t("settings.data.restoreAsk"), words, buttons)) !== 0) return false;
  await stageBackup(data, backup.folder, time);
  return true;
}

/** Tells the person why no copy was restored, after which they may pick another. */
async function tellRefused(error: unknown, text: i18n, { errors }: FailedStart): Promise<void> {
  const why = {
    notWorkspace: text.t("settings.data.restoreRefused.notWorkspace"),
    damaged: text.t("settings.data.restoreRefused.damaged"),
    otherVersion: text.t("settings.data.restoreRefused.otherVersion"),
    inUse: text.t("settings.data.restoreRefused.inUse"),
  };
  const refused = error instanceof BackupRefused;
  if (!refused) errors.write(error, "start", new Date());
  const said = refused ? why[error.reason] : text.t("settings.data.restoreFailed");
  await ask(said, "", [text.t("errors.startBack")]);
}

/** Asks whether to start with an empty workspace, and gives whether the next start makes one. */
async function emptied(data: string, text: i18n, { errors }: FailedStart): Promise<boolean> {
  const aside = damagedAside(data, stamp(new Date()));
  const back = text.t("errors.startBack");
  const { message, detail } = emptyStartWords(text, aside);
  // It is a big step, so Return goes back.
  if ((await ask(message, detail, [text.t("errors.startEmpty"), back], 1)) !== 0) return false;
  const logs = (error: unknown) => errors.write(error, "start", new Date());
  try {
    await moveDamagedAside(data, aside, logs);
  } catch (error) {
    const notMoved = notMovedWords(text, logs(error));
    await ask(notMoved.message, notMoved.detail, [back]);
    return false;
  }
  // The next start can fail for another reason, before its notice says where the workspace is.
  logs(`The damaged workspace is kept in ${aside}`);
  return true;
}

/** Asks what to do about the workspace until the person restores a copy, starts empty or quits. */
async function offerWays(
  words: ReturnType<typeof workspaceTroubleWords>,
  text: i18n,
  start: FailedStart,
): Promise<void> {
  const { ways, quitFirst } = words;
  const names: Record<WayOut, string> = {
    restore: text.t("settings.data.restoreTitle"),
    empty: text.t("errors.startEmpty"),
    quit: text.t("menu.quit", { product: text.t("product") }),
  };
  const buttons = ways.map((way) => names[way]);
  const first = quitFirst ? ways.indexOf("quit") : 0;
  const way = ways[await ask(words.message, words.detail, buttons, first)];
  if (way === undefined || way === "quit") return;
  const data = app.getPath("userData");
  try {
    const goesOn = way === "empty" ? emptied(data, text, start) : restoredCopy(data, text);
    // No page has had the link of a job this start came with.
    if (await goesOn) return startAgain(app, "keepsLink");
  } catch (error) {
    await tellRefused(error, text, start);
  }
  return offerWays(words, text, start);
}

/**
 * Takes away the window the start had made. A second start would bring it to the front blank, and
 * closing it would quit the app under the box.
 */
function leaveOnlyBox(): void {
  app.removeAllListeners("second-instance");
  app.removeAllListeners("window-all-closed");
  // Electron quits with the last window when nothing listens.
  app.on("window-all-closed", () => undefined);
  for (const window of BrowserWindow.getAllWindows()) window.destroy();
}

/** Logs why the start failed, and says it to the person. */
export async function failedToStart(cause: unknown, start: FailedStart): Promise<void> {
  leaveOnlyBox();
  console.error(described(cause));
  const log = start.errors.write(cause, "start", new Date());
  const data = app.getPath("userData");
  const restored = isRestoreTried(data);
  const language = start.language ?? firstSupportedLanguage(app.getPreferredSystemLanguages());
  const text = await startMainI18n(language);
  // The start after this one goes back from a restored workspace by itself.
  const trouble =
    restored || stoppedBefore(cause) ? undefined : await workspaceTrouble(data, cause);
  if (trouble !== undefined)
    return offerWays(workspaceTroubleWords(trouble, text, log), text, start);
  if (start.hidden) return;
  dialog.showErrorBox(text.t("errors.startTitle"), startFailureWords(cause, text, log, restored));
}
