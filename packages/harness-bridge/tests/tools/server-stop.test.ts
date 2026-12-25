// The stop of a tool server whose store is still opening, as a turn that ends at once makes it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { fitTools, serveTools, startFitTools } from "../../src/tools/server.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

/** Runs `body` in a folder of its own, which has to go in one step once the server has stopped. */
async function inFolder(body: (folder: string) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "server-stop-"));
  try {
    await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("a stop waits for a store that is still opening and closes it, also when asked twice", () =>
  inFolder(async (folder) => {
    const held = Promise.withResolvers<void>();
    const tools = Effect.promise(() => held.promise).pipe(Effect.as(fitTools({ folder, run: 1 })));
    const server = await serveTools(Layer.unwrap(tools));
    const files = () => readdirSync(folder);
    const stops = Promise.all([server.stop().then(files), server.stop().then(files)]);
    // A stop that waits for no store is over by the time a later server has come and gone.
    const later = await serveTools(Layer.empty);
    await later.stop();
    held.resolve();
    // An open store has two more files beside its own.
    assert.deepEqual(await stops, [[DATABASE_FILE], [DATABASE_FILE]]);
  }));

void test("a stop ends and tells why when the store could not open", () =>
  inFolder(async (folder) => {
    mkdirSync(join(folder, DATABASE_FILE));
    const server = await startFitTools({ folder, run: 1 });
    await assert.rejects(server.stop(), /Failed to open database/);
    await assert.rejects(server.stop(), /Failed to open database/);
    await assert.rejects(fetch(server.url), TypeError);
  }));

void test("a stop gives up on tools that do not open in 8 seconds, and what opens later is closed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const held = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  const store = Effect.acquireRelease(
    Effect.promise(() => held.promise),
    () => Effect.sync(closed.resolve),
  );
  const server = await serveTools(Layer.effectDiscard(store));
  const stopping = assert.rejects(server.stop(), /had not opened 8 s after their stop/);
  t.mock.timers.tick(8_000);
  await stopping;
  await assert.rejects(fetch(server.url), TypeError);
  held.resolve();
  await closed.promise;
});
