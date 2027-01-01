// The stop of a tool server whose store is still opening, as a turn that ends at once makes it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { Server } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { serveTools, startFitTools } from "../../src/tools/server.ts";
import { runs } from "./test-folder.ts";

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

/** The store and the two files SQLite keeps beside it while it is open. */
const OPEN = [DATABASE_FILE, `${DATABASE_FILE}-shm`, `${DATABASE_FILE}-wal`];

void test("a stop waits for a store that is still opening and closes it, also when asked twice", (t) =>
  inFolder(async (folder) => {
    // The stop's own limit stands still, however slow the computer is.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const held = Promise.withResolvers<void>();
    const files = () => readdirSync(folder).toSorted();
    let opened: string[] = [];
    const reads = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`SELECT count(*) FROM applications`;
      opened = files();
    });
    const store = Layer.effectDiscard(reads).pipe(Layer.provide(storageLayer(folder)), Layer.orDie);
    const opening = Effect.promise(() => held.promise).pipe(Effect.as(store));
    const server = await serveTools(Layer.unwrap(opening));
    const stops = Promise.all([server.stop().then(files), server.stop().then(files)]);
    // A stop that waits for no store is over by the time a later server has come and gone.
    const later = await serveTools(Layer.empty);
    await later.stop();
    held.resolve();
    const left = await stops;
    assert.deepEqual(opened, OPEN);
    assert.deepEqual(left, [[DATABASE_FILE], [DATABASE_FILE]]);
  }));

void test("a stop ends and tells why when the store could not open", () =>
  inFolder(async (folder) => {
    mkdirSync(join(folder, DATABASE_FILE));
    const server = await startFitTools({ folder, run: 1 });
    await assert.rejects(server.stop(), /Failed to open database/);
    await assert.rejects(server.stop(), /Failed to open database/);
    await assert.rejects(fetch(server.url), TypeError);
  }));

void test("tools that get no port of the computer say so, and what they opened is closed", async (t) => {
  const acquired = Promise.withResolvers<void>();
  t.mock.method(Server.prototype, "listen", function (this: Server) {
    void acquired.promise.then(() => this.emit("error", new Error("No port is free")));
    return this;
  });
  const events: string[] = [];
  const store = Effect.acquireRelease(
    Effect.sync(() => {
      events.push("open");
      acquired.resolve();
    }),
    () => Effect.sync(() => void events.push("close")),
  );
  await assert.rejects(serveTools(Layer.effectDiscard(store)), /No port is free/);
  assert.deepEqual(events, ["open", "close"]);
});

void test("tools that get no port and whose store cannot open either say both", async (t) => {
  t.mock.method(Server.prototype, "listen", function (this: Server) {
    setImmediate(() => this.emit("error", new Error("No port is free")));
    return this;
  });
  const store = Layer.effectDiscard(Effect.die(new Error("The store is locked")));
  await assert.rejects(serveTools(store), (error) => {
    assert.ok(error instanceof AggregateError);
    const [first, second] = error.errors.map(String);
    assert.match(first ?? "", /No port is free/);
    assert.match(second ?? "", /The store is locked/);
    assert.equal(error.cause, error.errors[0]);
    return true;
  });
});

void test("a stop gives up on tools that do not open in 8 seconds, however often it is asked, and what opens later is closed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const held = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  const store = Effect.acquireRelease(
    Effect.promise(() => held.promise),
    () => Effect.sync(closed.resolve),
  );
  const server = await serveTools(Layer.effectDiscard(store));
  const first = server.stop();
  t.mock.timers.tick(5_000);
  const second = server.stop();
  assert.equal(second, first);
  t.mock.timers.tick(3_000);
  await assert.rejects(second, /had not opened 8 s after their stop/);
  await assert.rejects(fetch(server.url), TypeError);
  held.resolve();
  await closed.promise;
});
