// The IPC handlers of the applications' side chats (ARCHITECTURE §3.7). Each parses what the page
// sends before it is used (rule 26). A phone is served none of them (phone-calls.ts).
import { wipeDeleted } from "@applycalm/core/delete";
import { sideChatOf } from "@applycalm/core/side-chat";
import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { SIDE_CHANNELS, SideAskSchema, SideStopSchema } from "../shared/side-chat.ts";
import { handle } from "./ipc.ts";
import type { JobServices } from "./job-ipc.ts";
import { askSide } from "./side-chat-ask.ts";

export function serveSideChat(window: BrowserWindow, services: JobServices): void {
  const { runs, workspace, actionFailed } = services;
  /** Reports a failure, and lets the page's own button hear of it. */
  const told = <T>(doing: Promise<T>): Promise<T> =>
    doing.catch((error: unknown) => {
      actionFailed(error);
      throw error;
    });
  runs.sideChats.hears((application) => {
    if (!window.isDestroyed()) window.webContents.send(SIDE_CHANNELS.changed, String(application));
  });
  handle(window, SIDE_CHANNELS.read, ApplicationIdSchema, (id) =>
    workspace(sideChatOf(Number(id))),
  );
  handle(window, SIDE_CHANNELS.ask, SideAskSchema, (ask) => told(askSide(services, ask)));
  handle(window, SIDE_CHANNELS.stop, SideStopSchema, ({ application, question }) =>
    told(runs.sideChats.stopOne(Number(application), question)),
  );
  handle(window, SIDE_CHANNELS.clear, ApplicationIdSchema, async (id) => {
    await told(runs.sideChats.clear(Number(id)));
    // The words are out of the store. What is left of them in its file goes as after a delete.
    await workspace(wipeDeleted).catch(actionFailed);
  });
}
