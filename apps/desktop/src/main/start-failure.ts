// What the system's box says of a start that failed (ARCHITECTURE §9).
import type { i18n } from "i18next";
import { SignInsEncrypted } from "./kept-sign-ins.ts";
import { PolicyUnread } from "./managed-policy.ts";
import { NotPrivate } from "./private-folder.ts";
import { NoSandbox } from "./sandbox.ts";
import type { WorkspaceTrouble } from "./workspace-restore.ts";

/** Whether the failure reached the log file, and the file. */
export interface StartLog {
  readonly written: boolean;
  readonly file: string;
}

/** Whether the start stopped before it reached the workspace, for a reason the box says. */
export const stoppedBefore = (cause: unknown): boolean =>
  cause instanceof SignInsEncrypted ||
  cause instanceof NoSandbox ||
  cause instanceof NotPrivate ||
  cause instanceof PolicyUnread;

/** Where the details of the failure are, or that they are lost. */
const whereLogged = (text: i18n, log: StartLog): string =>
  `${log.written ? text.t("errors.logged") : text.t("errors.startLost")}\n${log.file}`;

/** What the person can do about a workspace that a start failed on. */
export type WayOut = "restore" | "empty" | "quit";

/**
 * The box of a start on a workspace whose file can't be read or is gone, that this build can't use,
 * or that a newer build of ApplyCalm wrote. Only the first two offer an empty workspace, which would
 * hide work that is whole in the others. The last advises the newest version, so its default button
 * quits and restores nothing. `ways` are its buttons.
 */
export function workspaceTroubleWords(trouble: WorkspaceTrouble, text: i18n, log: StartLog) {
  const messages = {
    damaged: text.t("errors.startDamaged"),
    missing: text.t("errors.startDamaged"),
    misread: text.t("errors.startMisread"),
    newer: text.t("errors.startNewer"),
  };
  const details = {
    damaged: text.t("errors.startDamagedDetail"),
    missing: text.t("errors.startMissingDetail"),
    misread: text.t("errors.startMisreadDetail"),
    newer: text.t("errors.startNewerDetail"),
  };
  const unreadable = trouble === "damaged" || trouble === "missing";
  const empty: readonly WayOut[] = unreadable ? ["empty"] : [];
  const ways: readonly WayOut[] = ["restore", ...empty, "quit"];
  return {
    message: messages[trouble],
    detail: `${details[trouble]}\n\n${whereLogged(text, log)}`,
    ways,
    quitFirst: trouble === "newer",
  };
}

/** What the person reads before an empty workspace takes the place of the damaged one. */
export const emptyStartWords = (text: i18n, aside: string) => ({
  message: text.t("errors.startEmptyAsk"),
  detail: [
    `${text.t("errors.startEmptyKeeps")}\n${aside}`,
    text.t("errors.startEmptyHides"),
    text.t("errors.startEmptyLater"),
  ].join("\n\n"),
});

/** The box of a damaged workspace that could not move aside, and is where it was. */
export const notMovedWords = (text: i18n, log: StartLog) => ({
  message: text.t("errors.startNotMoved"),
  detail: `${text.t("errors.startNotMovedDetail")}\n\n${whereLogged(text, log)}`,
});

/**
 * The box's words: why the app stopped, when its data folder could not be made or not made the
 * person's alone, when another package of ApplyCalm has to open here, or when it can't read the
 * organisation's settings file, then where the details are, or that they are lost. With `restored`,
 * any other failure was the first start on a restored workspace, which the next one goes back from.
 */
export function startFailureWords(
  cause: unknown,
  text: i18n,
  log: StartLog,
  restored = false,
): string {
  const where = whereLogged(text, log);
  if (cause instanceof SignInsEncrypted) return `${text.t("errors.startUnsigned")}\n\n${where}`;
  if (cause instanceof NoSandbox) return `${text.t("errors.startNoSandbox")}\n\n${where}`;
  if (cause instanceof PolicyUnread)
    return `${text.t("errors.startPolicy")}\n${cause.file}\n\n${where}`;
  if (!(cause instanceof NotPrivate))
    return restored ? `${text.t("errors.startRestored")}\n\n${where}` : where;
  const why = cause.made ? text.t("errors.startNotPrivate") : text.t("errors.startNoFolder");
  return `${why}\n${cause.folder}\n\n${where}`;
}
