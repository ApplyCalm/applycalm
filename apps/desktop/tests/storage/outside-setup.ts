// A real data folder and workspace for the tests of the agents outside ApplyCalm.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OutsideAgents, type OutsideOptions } from "../../src/main/outside-agents.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { OutsideAgentsView, OutsideJob } from "../../src/shared/outside-agents.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { outsideAgent } from "../outside-agent.ts";
import { inWorkspace } from "./job-run-setup.ts";

export const LIMIT = { timeout: 20_000 };
// Made-up data only (AGENTS.md, rule 8).
export const GRID = { company: "Harbor Grid", role: "Designer" };
export const LINK = "https://harbor-grid.example/jobs/7";

/** One start of the app on `data`, and what it told the page and the person. */
export interface Outside {
  readonly agents: OutsideAgents;
  readonly data: string;
  readonly settings: ReturnType<typeof settingsKeeper>;
  readonly workspace: Workspace;
  /** The folder of the workspace. */
  readonly folder: string;
  readonly cards: (OutsideJob | undefined)[];
  readonly added: number[];
  readonly failed: unknown[];
  /** What Settings showed at each change it was told of. */
  readonly views: OutsideAgentsView[];
  /** The next card that waits, or the one that waits now. */
  readonly card: () => Promise<OutsideJob>;
  /** The app started again on the same data, after this one quit. */
  readonly again: () => Promise<Outside>;
}

type Part = Partial<Pick<OutsideOptions, "holdMs" | "now">>;
type Place = Pick<Outside, "data" | "workspace" | "folder">;

function startOf(place: Place, initial: Settings, part: Part): Outside {
  const { data, workspace } = place;
  const settings = settingsKeeper(join(data, "settings.json"), initial);
  const told: Pick<Outside, "cards" | "added" | "failed" | "views"> = {
    cards: [],
    added: [],
    failed: [],
    views: [],
  };
  let next = Promise.withResolvers<OutsideJob>();
  const agents: OutsideAgents = new OutsideAgents({
    data,
    settings,
    workspace,
    changed: () => told.views.push(agents.view()),
    failed: (error) => told.failed.push(error),
    added: (id) => told.added.push(id),
    waits: (job) => {
      told.cards.push(job);
      if (job === undefined) next = Promise.withResolvers();
      else next.resolve(job);
    },
    ...part,
  });
  const again = async () => {
    await agents.quit();
    const later = startOf(place, settings.current(), part);
    await later.agents.start();
    return later;
  };
  return { ...place, ...told, agents, settings, again, card: () => next.promise };
}

export const inOutside = (body: (outside: Outside) => Promise<void>, part: Part = {}) =>
  inWorkspace(async (workspace, folder) => {
    const data = mkdtempSync(join(tmpdir(), "applycalm-outside-"));
    const outside = startOf(
      { data, workspace, folder },
      { language: "en", appearance: "system" },
      part,
    );
    try {
      await body(outside);
    } finally {
      await outside.agents.quit();
      rmSync(data, { recursive: true, force: true });
    }
  });

/** What Settings shows while it is on. */
export function onView({ agents }: Pick<Outside, "agents">) {
  const view = agents.view();
  assert.ok(view.state === "on", view.state);
  return view;
}

/** An agent outside the app, with the address and the key Settings shows now. */
export const agentOf = (outside: Pick<Outside, "agents">) => outsideAgent(onView(outside));

/** Runs `body` while another program holds the port of an endpoint that was on. */
export async function withPortTaken(outside: Outside, body: () => Promise<void>): Promise<void> {
  const { agents } = outside;
  const { port } = new URL(onView(outside).address);
  await agents.turn(false);
  const other = createServer();
  other.listen(Number(port), "127.0.0.1");
  await once(other, "listening");
  try {
    await agents.turn(true);
    await body();
  } finally {
    other.close();
  }
}
