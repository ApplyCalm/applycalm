// What the system's box says of a start that failed (ARCHITECTURE §9).
import type { i18n } from "i18next";
import { SignInsEncrypted } from "./kept-sign-ins.ts";
import { PolicyUnread } from "./managed-policy.ts";
import { NotPrivate } from "./private-folder.ts";
import { NoSandbox } from "./sandbox.ts";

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

/**
 * The box of a start on a workspace that is damaged, or that a newer build of ApplyCalm wrote. The
 * second advises the newest version, so its default button quits and restores nothing.
 */
export function workspaceTroubleWords(trouble: "damaged" | "newer", text: i18n, log: StartLog) {
  const damaged = trouble === "damaged";
  const detail = damaged ? text.t("errors.startDamagedDetail") : text.t("errors.startNewerDetail");
  return {
    message: damaged ? text.t("errors.startDamaged") : text.t("errors.startNewer"),
    detail: `${detail}\n\n${whereLogged(text, log)}`,
    quitFirst: !damaged,
  };
}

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
