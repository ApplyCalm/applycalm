// IPC handlers for job searches, the named groups that hold applications (rule 26; T3_FEATURES §1).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { followSettings, searchAgents } from "@applycalm/core/search-agents";
import { listLooks } from "@applycalm/core/job-looks";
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
  SearchAgentPickSchema,
  SearchIdSchema,
  SearchNameSchema,
  searchNumber,
} from "../shared/searches.ts";
import { handle } from "./ipc.ts";
import { pickSearchAgent } from "./job-agent.ts";
import { searchLook } from "./find-view.ts";
import type { JobServices } from "./job-ipc.ts";
import { pickedAgent } from "./run-agent.ts";

/** Every job search as the page shows it, with the agent its new applications start with. */
async function shownSearches({ workspace, agentOf }: JobServices) {
  const own = await workspace(searchAgents);
  const looks = new Map((await workspace(listLooks)).map((look) => [look.id, look]));
  return (await workspace(listSearches)).map(({ id, name }) => ({
    id: String(id),
    name,
    agent: pickedAgent(agentOf(own.get(id))),
    ownAgent: own.has(id),
    look: searchLook(looks.get(id)),
  }));
}

export function serveSearches(window: BrowserWindow, services: JobServices): void {
  const { workspace } = services;
  const send = (channel: string, value?: string) => {
    if (!window.isDestroyed()) window.webContents.send(channel, value);
  };
  handle(window, CHANNELS.listSearches, Schema.Undefined, () => shownSearches(services));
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
  handle(window, CHANNELS.pickSearchAgent, SearchAgentPickSchema, async (pick) => {
    const accepted = await pickSearchAgent(services, pick);
    send(CHANNELS.searchesChanged);
    return accepted;
  });
  handle(window, CHANNELS.dropSearchAgent, SearchIdSchema, async (search) => {
    await workspace(followSettings(Number(search)));
    send(CHANNELS.searchesChanged);
  });
}
