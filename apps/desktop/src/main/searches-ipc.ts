// IPC handlers for job searches, the named groups that hold applications (rule 26; T3_FEATURES §1).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import {
  addSearch,
  listSearches,
  moveSearch,
  putInSearch,
  removeSearch,
  renameSearch,
} from "@applycalm/core/searches";
import { CHANNELS } from "../shared/bridge.ts";
import {
  MoveSearchSchema,
  PutInSearchSchema,
  RenameSearchSchema,
  SearchIdSchema,
  SearchNameSchema,
  searchNumber,
} from "../shared/searches.ts";
import { handle } from "./ipc.ts";
import type { Workspace } from "./workspace.ts";

export function serveSearches(window: BrowserWindow, workspace: Workspace): void {
  const send = (channel: string, value?: string) => {
    if (!window.isDestroyed()) window.webContents.send(channel, value);
  };
  handle(window, CHANNELS.listSearches, Schema.Undefined, async () =>
    (await workspace(listSearches)).map(({ id, name }) => ({ id: String(id), name })),
  );
  handle(window, CHANNELS.addSearch, SearchNameSchema, async (name) => {
    const id = await workspace(addSearch(name));
    send(CHANNELS.searchesChanged);
    return String(id);
  });
  handle(window, CHANNELS.renameSearch, RenameSearchSchema, async ({ search, name }) => {
    await workspace(renameSearch(Number(search), name));
    send(CHANNELS.searchesChanged);
  });
  handle(window, CHANNELS.moveSearch, MoveSearchSchema, async ({ search, before }) => {
    await workspace(moveSearch(Number(search), searchNumber(before)));
    send(CHANNELS.searchesChanged);
  });
  handle(window, CHANNELS.removeSearch, SearchIdSchema, async (search) => {
    await workspace(removeSearch(Number(search)));
    send(CHANNELS.searchesChanged);
  });
  handle(window, CHANNELS.putInSearch, PutInSearchSchema, async ({ application, search }) => {
    await workspace(putInSearch(Number(application), searchNumber(search)));
    send(CHANNELS.jobChanged, application);
  });
}
