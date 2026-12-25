// IPC handlers for the Applications page: listing, search, and thread state (rule 26).
import { type BrowserWindow, clipboard } from "electron";
import { Schema } from "effect";
import { setFollowUp } from "@applycalm/core/follow-ups";
import { setSettled } from "@applycalm/core/settle";
import {
  listThreadStates,
  renameApplication,
  searchApplications,
  setPinned,
  setSnoozed,
} from "@applycalm/core/threads";
import { CHANNELS } from "../shared/bridge.ts";
import { FOLLOW_UP_CHANNELS, FollowUpInputSchema } from "../shared/follow-ups.ts";
import {
  CopyTextSchema,
  PinInputSchema,
  RenameInputSchema,
  SearchQuerySchema,
  SettleInputSchema,
  SnoozeInputSchema,
} from "../shared/threads.ts";
import { listListedApplications } from "./applications-view.ts";
import { handle } from "./ipc.ts";
import type { Telling } from "./telling.ts";
import type { Workspace } from "./workspace.ts";

/**
 * Serves the Applications page, search, and thread state from the workspace (ARCHITECTURE §6).
 * `rested` hears of each snooze and settle and of their end, which can move when one goes on.
 */
export function serveApplications(
  window: BrowserWindow,
  workspace: Workspace,
  folder: string,
  { changed, rested }: Pick<Telling, "changed"> & { readonly rested: () => void },
): void {
  handle(window, CHANNELS.listApplications, Schema.Undefined, () =>
    workspace(listListedApplications),
  );
  handle(window, CHANNELS.searchApplications, SearchQuerySchema, async (query) => {
    const ids = await workspace(searchApplications(folder, query));
    return ids.map(String);
  });
  handle(window, CHANNELS.listThreadStates, Schema.Undefined, async () => {
    const states = await workspace(listThreadStates);
    return states.map((state) => ({
      applicationId: String(state.applicationId),
      pinned: state.pinned,
      snoozedUntil: state.snoozedUntil,
      settledAt: state.settledAt,
      searchId: state.searchId === null ? null : String(state.searchId),
      name: state.name,
    }));
  });
  handle(window, CHANNELS.setPinned, PinInputSchema, async ({ application, pinned }) => {
    await workspace(setPinned(Number(application), pinned));
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.jobChanged, application);
  });
  handle(window, CHANNELS.setSnoozed, SnoozeInputSchema, async ({ application, until }) => {
    await workspace(setSnoozed(Number(application), until));
    rested();
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.jobChanged, application);
  });
  handle(window, CHANNELS.setSettled, SettleInputSchema, async ({ application, settled }) => {
    await workspace(setSettled(Number(application), settled));
    rested();
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.jobChanged, application);
  });
  handle(window, FOLLOW_UP_CHANNELS.set, FollowUpInputSchema, async ({ application, day }) => {
    await workspace(setFollowUp(Number(application), day));
    changed(Number(application));
  });
  handle(window, CHANNELS.renameApplication, RenameInputSchema, async ({ application, name }) => {
    await workspace(renameApplication(Number(application), name));
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.jobChanged, application);
  });
  handle(window, CHANNELS.copyText, CopyTextSchema, (text) => clipboard.writeText(text));
}
