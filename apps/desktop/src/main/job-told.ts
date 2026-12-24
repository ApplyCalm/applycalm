// What a job turn reads of the person's: their messages, the pictures attached to them once the
// site is confirmed, and the app's language, which the agent writes to them in (ARCHITECTURE §12.1;
// PROGRESS, Questions 78 and 88).
import { noteMissingFiles, toldAfterSite } from "@applycalm/core/attachments";
import { takeMessages } from "@applycalm/core/messages";
import { Effect } from "effect";
import { atOnce, checkedMentions } from "./job-mentions.ts";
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
  // What they mentioned waits for a turn after the site is confirmed, as their files do.
  const { mentioned: _later, ...told } = await next.workspace(takeMessages(application));
  next.changed(application);
  return { ...told, appLanguage };
};

type AfterSite = Pick<NextTurns, "workspace" | "folder" | "appLanguage" | "changed">;

/**
 * The same, with the files attached to the messages, for a turn after the site is confirmed. The
 * feed names the files the turn works without (Next 254). `now` reads what the messages mention.
 * The turn runs it once its every other wait is over, so nothing removed meanwhile reaches the
 * agent, and nothing at all once the person took the site back.
 */
export const readyAfterSite = async (
  next: AfterSite,
  application: number,
  signal?: AbortSignal,
) => {
  const appLanguage = next.appLanguage();
  const { mentioned, ...told } = await next.workspace(toldAfterSite(next.folder, application));
  if (told.missingFiles) await next.workspace(noteMissingFiles(application, told.missingFiles));
  next.changed(application);
  const reading =
    mentioned && (await checkedMentions(next.workspace, application, mentioned, signal));
  const now = Effect.gen(function* () {
    const facts = reading && (yield* atOnce(reading));
    return facts ? { mentioned: facts } : {};
  });
  return { told: { ...told, appLanguage }, now };
};

/** What `readyAfterSite` reads, for a turn that waits for nothing after it. */
export const toldAfterSiteTo = async (
  next: AfterSite,
  application: number,
  signal?: AbortSignal,
) => {
  const { told, now } = await readyAfterSite(next, application, signal);
  return { ...told, ...(await next.workspace(now)) };
};
