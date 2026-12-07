// A quit while a turn works (Next 91). The app stops the turn and records how its run ended before
// it exits, whether the system asks it to quit or the person closes its window. Before, the run
// stayed `working` until the next start, and Codex was left to the operating system.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
// The turn opens the job, then works until it is stopped.
const TURNS = {
  turns: [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true }],
};

/** Starts the app on a fresh folder with a turn at work, and gives its application's id. */
async function turnAtWork(
  name: string,
): Promise<{ app: RunningApp; userData: string; id: number }> {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(TURNS)}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    await send(app.page, say, LINK);
    await shown(app.page.getByRole("button", { name: say("composer.stop") }), { timeout: STEP_MS });
    return { app, userData, id: Number(shownId(app.page)) };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/** How the last run of `id` ended, read from the workspace on disk once the app has quit. */
async function lastEnding(userData: string, id: number) {
  const runs = await Effect.runPromise(
    Effect.provide(runsOf(id), storageLayer(join(userData, "workspace"))),
  );
  const last = runs.at(-1);
  const event = last?.events.at(-1);
  const reason = event?.kind === "ended" ? event.reason : event?.kind;
  return { state: last?.state, reason, endedAt: typeof last?.endedAt === "string" };
}

// As a turn the app stopped at its start records it (endWorkingRuns).
const STOPPED = { state: "failed", reason: "stopped", endedAt: true };

void test(
  "a quit the system asks for stops the turn and records it, then the app exits",
  LIMIT,
  async () => {
    const { app, userData, id } = await turnAtWork("quit-system");
    // close() sends SIGTERM, and fails when the app was still running 10 s later.
    await app.close();
    assert.deepEqual(await lastEnding(userData, id), STOPPED);
  },
);

void test(
  "closing the window stops the turn and records it, then the app exits",
  LIMIT,
  async () => {
    const { app, userData, id } = await turnAtWork("quit-window");
    try {
      await app.page.evaluate(() => {
        setTimeout(() => {
          window.close();
        }, 0);
      });
      await app.quits();
    } finally {
      await app.close();
    }
    assert.deepEqual(await lastEnding(userData, id), STOPPED);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
