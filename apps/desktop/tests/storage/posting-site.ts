// What the tests of the posting watch share: a real local server that stands for the jobs' sites,
// whose answers a test sets, and a watch of a new workspace file with a clock of its own.
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { Effect, Layer } from "effect";
import type { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { postingWatch, type PostingWatchOptions } from "../../src/main/posting-watch.ts";
import { testFolder } from "./folder.ts";
import { allowLocalSite } from "./local-sites.ts";

// Made-up data only (AGENTS.md, rule 8). 2026-12-03 at 14:00 UTC.
export const NOW = Date.UTC(2026, 11, 3, 14, 0);
export const HOUR = 60 * 60 * 1000;

/** Each path's answer, which a test changes as a posting closes, and every path asked. */
export const answers = new Map<string, number>();
/** What happens elsewhere once a path was asked, before its answer goes out. */
export const meanwhile = new Map<string, () => Promise<void>>();
/** In place of a status: the site hangs up without an answer, as when a network is not back. */
export const NO_ANSWER = 0;
const asked: string[] = [];

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(address.port);
    });
  });
}
const server = createServer((request, response) => {
  const path = request.url ?? "/";
  asked.push(path);
  const acts = [...meanwhile].flatMap(([from, act]) => (from === path ? [act()] : []));
  void Promise.all(acts).then(() => {
    const status = answers.get(path) ?? 200;
    if (status === NO_ANSWER) return void request.socket.destroy();
    return void response.writeHead(status).end("<!doctype html><title>Orchard Lane</title>");
  });
});
export const port = await listen(server);
// This server is on this computer, so it answers as a test build's own site.
allowLocalSite(`http://127.0.0.1:${String(port)}`);
after(() => {
  server.closeAllConnections();
  server.close();
});
// Made once the server listens, so its removal comes after the server has closed.
const runs = testFolder("posting-watch");

/** A workspace in a new folder whose clock reads `clock.now`, as the app's own runs work in it. */
function workspaceAt(clock: { now: number }) {
  const folder = mkdtempSync(join(runs, "posting-watch-"));
  return <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
    Effect.runPromise(
      TestClock.setTime(clock.now).pipe(
        Effect.andThen(effect),
        Effect.provide(Layer.merge(storageLayer(folder), TestClock.layer())),
      ),
    );
}

/** A computer on which nothing makes the check wait, and a check once a day. */
export const FREE = { mayRun: async () => true, checkDays: () => 1, online: () => true };

/** A watch of a new workspace, with the applications it settled and told the page about. */
export function watched(
  clock: { now: number },
  playbooks: readonly Playbook[] = [],
  background: PostingWatchOptions["background"] = FREE,
) {
  const workspace = workspaceAt(clock);
  const settled: number[] = [];
  const changed: number[] = [];
  const watch = postingWatch({
    workspace,
    playbooks,
    background,
    settle: async (application) => {
      settled.push(application);
    },
    changed: (application) => changed.push(application),
  });
  const job = (path: string) =>
    workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: `http://127.0.0.1:${String(port)}${path}`,
        status: "in_progress",
      }),
    );
  const states = async () =>
    (await workspace(listApplications))
      .toSorted((a, b) => a.id - b.id)
      .map(({ status, postingState, postingClosedAt }) => ({
        status,
        postingState,
        postingClosedAt,
      }));
  return { workspace, watch, settled, changed, job, states };
}

export const timesAsked = (path: string) => asked.filter((seen) => seen === path).length;
