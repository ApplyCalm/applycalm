// What the system's box says of a start that failed (ARCHITECTURE §9).
import type { i18n } from "i18next";
import { NotPrivate } from "./private-folder.ts";

/** Whether the failure reached the log file, and the file. */
export interface StartLog {
  readonly written: boolean;
  readonly file: string;
}

/**
 * The box's words: why the app stopped and the folder, when its data folder could not be made or
 * not made the person's alone, then where the details are, or that they are lost.
 */
export function startFailureWords(cause: unknown, text: i18n, log: StartLog): string {
  const said = log.written ? text.t("errors.logged") : text.t("errors.startLost");
  const where = `${said}\n${log.file}`;
  if (!(cause instanceof NotPrivate)) return where;
  const why = cause.made ? text.t("errors.startNotPrivate") : text.t("errors.startNoFolder");
  return `${why}\n${cause.folder}\n\n${where}`;
}
