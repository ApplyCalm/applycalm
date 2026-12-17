// What a job turn reads of the person's: their messages, the pictures attached to them once the
// site is confirmed, and the app's language, which the agent writes to them in (ARCHITECTURE §12.1;
// PROGRESS, Questions 78 and 88).
import { toldAfterSite } from "@applycalm/core/attachments";
import { toldMessages } from "@applycalm/core/messages";
import type { NextTurns } from "./job-next.ts";

/** What the person wrote to the agent about `application`, what is new to the next turn, and the app's language. */
export const messagesTo = async (
  next: Pick<NextTurns, "workspace" | "appLanguage">,
  application: number,
) => {
  // As Settings holds it when the turn starts, before any read the person can change it during.
  const appLanguage = next.appLanguage();
  return { ...(await next.workspace(toldMessages(application))), appLanguage };
};

/** The same, with the pictures attached to the messages, for a turn after the site is confirmed. */
export const toldAfterSiteTo = async (
  next: Pick<NextTurns, "workspace" | "folder" | "appLanguage">,
  application: number,
) => {
  const appLanguage = next.appLanguage();
  return { ...(await next.workspace(toldAfterSite(next.folder, application))), appLanguage };
};
