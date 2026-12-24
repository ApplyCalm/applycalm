// The turns after the site is confirmed, each made for one application whose CV is approved, and a
// store that changes just before a turn's last read of it.
import assert from "node:assert/strict";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { fillingTurn } from "../../src/main/job-fill.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import { emailTurnScope, packTurnScope } from "../../src/main/job-pack.ts";
import type { TurnScope } from "../../src/main/job-run.ts";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { LINK } from "./approved-fill.ts";

/** What the turns of an application read, with no turn at work. */
export const nextOf = (folder: string, workspace: Workspace): NextTurns => ({
  workspace,
  folder,
  changed: () => undefined,
  playbooks: [],
  appLanguage: () => "en",
  runTurn: () => Promise.resolve(false),
  runIfIdle: () => Promise.resolve(false),
});

type Turn = (next: NextTurns, application: number) => Promise<TurnScope>;
export const TURNS: Readonly<Record<string, Turn>> = {
  fill: (next, application) => fillingTurn(next, application, LINK),
  pack: (next, application) => packTurnScope(next, application, LINK),
  email: (next, application) => emailTurnScope(next, application, LINK),
  tailor: async (next, application) => (await tailoringTurn(next, application, LINK)).scope,
};

/** What `scope` tells the agent as data. */
export async function dataOf({ turn }: TurnScope): Promise<object> {
  const signal = new AbortController().signal;
  const { task } = typeof turn === "function" ? await turn(signal) : turn;
  const data: unknown = JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
  assert.ok(typeof data === "object" && data !== null);
  return data;
}

/** `workspace`, which runs `change` just before the read numbered `last`, and counts its reads. */
export function changing(workspace: Workspace, last: number, change: () => Promise<void>) {
  const seen = { reads: 0 };
  const watched: Workspace = async (effect) => {
    seen.reads += 1;
    if (seen.reads === last) await change();
    return workspace(effect);
  };
  return { seen, watched };
}

/** Takes back every site the person confirmed, as they can in Settings while a turn is at work. */
export async function takeSitesBack(workspace: Workspace) {
  for (const { id } of await workspace(listConfirmedSites))
    await workspace(revokeConfirmedSite(id));
}
