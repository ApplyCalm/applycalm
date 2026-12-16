// What tab-host.ts has a turn's tools and the person do at once, for turn-person.e2e.ts, with a
// real tab and the workspace's real file: a read or a move refused off the public web lands while
// the person's Take control is still looked up, one lands after the agent handed the tab over, and
// one lands while the tab is the agent's (Question 77). It writes how each turn was stopped, or
// "none", and whether the tools ended it, to the file the test names.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { Effect, type Fiber } from "effect";
import { BrowserWindow } from "electron";
import { offTheWeb, tookControl } from "../../src/main/job-tools.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { turnEnds } from "../../src/main/turn-ends.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

type Turn = Fiber.Fiber<string, unknown>;

/** Runs both turns in a tab that never shows, and writes how each was stopped to `result`. */
export async function turnOfTab({ result }: { result: string }): Promise<void> {
  const window = new BrowserWindow({ show: false });
  const page = window.webContents;
  const runs = {
    options: { workspace: openWorkspace(join(dirname(result), "workspace")) },
    working: new Map<number, Turn>(),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    driven: new Map<
      number,
      { readonly run: number; readonly owner: ReturnType<typeof agentDrives> }
    >(),
  };
  const ongoing = new AbortController().signal;
  // The person takes the tab, and the read refused off the web lands before their take is kept.
  const taken = Effect.runFork(Effect.never);
  const takenTab = { run: 1, owner: agentDrives(page, () => undefined) };
  runs.working.set(1, taken);
  runs.driven.set(1, takenTab);
  const taking = tookControl(runs, 1, takenTab);
  const ended = [offTheWeb(runs, 1, ongoing)];
  await taking;
  takenTab.owner.stop();
  // The agent handed the tab over, as ac_handoff does, and a read refused off the web lands after.
  const handed = Effect.runFork(Effect.never);
  const handedTab = { run: 2, owner: agentDrives(page, () => undefined) };
  runs.working.set(2, handed);
  runs.driven.set(2, handedTab);
  handedTab.owner.toPerson();
  ended.push(offTheWeb(runs, 2, ongoing));
  // The tab is still the agent's when a read refused off the web lands, so the tools end the turn.
  const kept = Effect.runFork(Effect.never);
  const keptTab = { run: 3, owner: agentDrives(page, () => undefined) };
  runs.working.set(3, kept);
  runs.driven.set(3, keptTab);
  ended.push(offTheWeb(runs, 3, ongoing));
  const stopped = [taken, handed, kept].map((turn) => runs.stoppedBy.get(turn) ?? "none");
  await Promise.all([runs.ends.stop(handed), runs.ends.stop(kept)]);
  handedTab.owner.stop();
  keptTab.owner.stop();
  window.destroy();
  writeFileSync(result, `${JSON.stringify({ stopped, ended })}\n`);
}
