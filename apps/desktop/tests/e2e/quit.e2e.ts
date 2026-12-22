// A quit while a turn works (Next 91). The app stops the turn and records how its run ended before
// it exits, whether the system asks it to quit or the person closes its window. Before, the run
// stayed `working` until the next start, and Codex was left to the operating system.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  assertNoShaderData,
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
const silent = await silentServer();
after(async () => {
  await forms.close();
  await silent.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
// The turn opens the job, then works until it is stopped.
const TURNS = {
  turns: [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true }],
};

/** A server that answers no request, so the job page the agent opens there is still loading. */
async function silentServer() {
  const opened = Promise.withResolvers<void>();
  const server = createServer((request) => {
    // The posting watch asks the job's address too, with Node's fetch. Only the tab navigates.
    if (request.headers["sec-fetch-mode"] === "navigate") opened.resolve();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  startedSites.push(`http://127.0.0.1:${String(port)}`);
  return {
    link: `http://127.0.0.1:${String(port)}/careers/job`,
    /** Answers once the tab has asked for the page, and fails if it has not in `ms`. */
    opened: async (ms: number) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`The tab asked for no page in ${String(ms)} ms`));
        }, ms);
      });
      try {
        await Promise.race([opened.promise, late]);
      } finally {
        clearTimeout(timer);
      }
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Starts the app on a fresh folder with a turn at work on `link`, and gives its application's id. */
async function turnAtWork(
  name: string,
  link = LINK,
  shaderCache: "default" | "off" = "off",
): Promise<{ app: RunningApp; userData: string; id: number }> {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(TURNS)}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light" }, {}, shaderCache);
  const say = messagesOf("en");
  try {
    await send(app.page, say, link);
    await shown(app.page.getByRole("button", { name: say("composer.stop"), exact: true }), {
      timeout: STEP_MS,
    });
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
  const cutOff = event?.kind === "ended" && "cutOff" in event ? event.cutOff : undefined;
  return { state: last?.state, reason, cutOff, endedAt: typeof last?.endedAt === "string" };
}

// As a turn the app stopped at its start records it (endWorkingRuns).
const STOPPED = { state: "failed", reason: "stopped", cutOff: "agent", endedAt: true };

void test(
  "a quit the system asks for stops the turn and records it, then the app exits",
  LIMIT,
  async () => {
    const { app, userData, id } = await turnAtWork("quit-system", LINK, "default");
    // close() sends SIGTERM, and fails when the app was still running 10 s later.
    await app.close();
    assert.deepEqual(await lastEnding(userData, id), STOPPED);
  },
);

void test("a fresh test profile quits without saving shaders", LIMIT, async () => {
  const { app, userData, id } = await turnAtWork("quit-shaders");
  await app.close();
  assert.deepEqual(await lastEnding(userData, id), STOPPED);
  assertNoShaderData(userData);
});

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

void test(
  "closing the window as the agent opens a page stops the turn while the tab is still there",
  LIMIT,
  async () => {
    const { app, userData, id } = await turnAtWork("quit-window-loading", silent.link);
    try {
      await silent.opened(STEP_MS);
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
