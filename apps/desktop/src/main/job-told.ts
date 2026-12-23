// What a job turn reads of the person's: their messages, the pictures attached to them once the
// site is confirmed, and the app's language, which the agent writes to them in (ARCHITECTURE §12.1;
// PROGRESS, Questions 78 and 88).
import { noteMissingFiles, toldAfterSite } from "@applycalm/core/attachments";
import { takeMessages } from "@applycalm/core/messages";
import type { NextTurns } from "./job-next.ts";

/**
 * What the person wrote to the agent about `application`, what is new to the turn at work, which
 * takes the queued ones, and the app's language.
 */
export const messagesTo = async (
  next: Pick<NextTurns, "workspace" | "appLanguage" | "changed">,
  application: number,
) => {
  // As Settings holds it when the turn starts, before any read the person can change it during.
  const appLanguage = next.appLanguage();
  const told = await next.workspace(takeMessages(application));
  next.changed(application);
  return { ...told, appLanguage };
};

/**
 * The same, with the files attached to the messages, for a turn after the site is confirmed. The
 * feed names the files the turn works without (Next 254).
 */
export const toldAfterSiteTo = async (
  next: Pick<NextTurns, "workspace" | "folder" | "appLanguage" | "changed">,
  application: number,
) => {
  const appLanguage = next.appLanguage();
  const told = await next.workspace(toldAfterSite(next.folder, application));
  if (told.missingFiles) await next.workspace(noteMissingFiles(application, told.missingFiles));
  next.changed(application);
  return { ...told, appLanguage };
};
