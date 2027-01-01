import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { Effect } from "effect";
import { errorLog } from "../../src/main/error-log.ts";
import { turnEnds, turnFailure } from "../../src/main/turn-ends.ts";
import { failingServer } from "../failing-server.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-errors-"));
after(() => rmSync(folder, { recursive: true, force: true }));
let made = 0;
const freshFile = (): string => join(folder, `data-${(made += 1)}`, "logs", "errors.log");
const AT = new Date("2026-12-04T11:14:03.120Z");
const LATER = new Date("2026-12-04T11:18:41.007Z");

void test("a posting sweep and the stopped turn report each nested failure once", async () => {
  const ends = turnEnds();
  const fiber = Effect.runFork(Effect.never);
  ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const [stop] = await Promise.allSettled([ends.stop(fiber)]);
  assert.equal(stop.status, "rejected");
  const settled = turnFailure([stop.reason, new Error("Failed to release the form")]);
  const sweep = turnFailure([settled, new Error("Failed to save the next posting")]);
  const log = errorLog(freshFile());
  log.write(sweep, "unhandledRejection", AT);
  log.write(stop.reason, "unhandledRejection", LATER);
  const text = readFileSync(log.file, "utf8");
  assert.equal(text.match(/Failed to close tools/g)?.length, 1);
  assert.match(text, /Failed to release the form/);
  assert.match(text, /Failed to save the next posting/);
  assert.equal(log.seen()?.count, 3);
});

void test("a posting opened from the workspace and its turn report a shared stop once", async () => {
  const ends = turnEnds();
  const fiber = Effect.runFork(Effect.never);
  ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const [stop] = await Promise.allSettled([ends.stop(fiber)]);
  assert.equal(stop.status, "rejected");
  for (const first of ["jobAction", "unhandledRejection"] as const) {
    const log = errorLog(freshFile());
    log.write(stop.reason, first, AT);
    log.write(stop.reason, first === "jobAction" ? "unhandledRejection" : "jobAction", LATER);
    assert.equal(log.seen()?.count, 1);
    assert.equal(readFileSync(log.file, "utf8").match(/Failed to close tools/g)?.length, 1);
  }
});

void test("Take control keeps refresh and lookup failures without repeating a failed stop", async () => {
  const ends = turnEnds();
  const fiber = Effect.runFork(Effect.never);
  ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const [stop] = await Promise.allSettled([ends.stop(fiber)]);
  assert.equal(stop.status, "rejected");
  const failure = turnFailure([
    new Error("Refresh failed"),
    new Error("Lookup failed"),
    stop.reason,
  ]);
  for (const first of [true, false]) {
    const log = errorLog(freshFile());
    if (first) log.write(stop.reason, "unhandledRejection", AT);
    log.write(failure, "takeControl", AT);
    if (!first) log.write(stop.reason, "unhandledRejection", LATER);
    const text = readFileSync(log.file, "utf8");
    assert.match(text, /Refresh failed/);
    assert.match(text, /Lookup failed/);
    assert.equal(text.match(/Failed to close tools/g)?.length, 1);
    assert.equal(log.seen()?.count, 3);
  }
});

void test("a late Take control report cannot reopen a dismissed shutdown failure", async () => {
  const ends = turnEnds();
  const fiber = Effect.runFork(Effect.never);
  ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const [stop] = await Promise.allSettled([ends.stop(fiber)]);
  assert.equal(stop.status, "rejected");
  const log = errorLog(freshFile());
  const notice = log.write(stop.reason, "unhandledRejection", AT);
  log.dismiss();
  assert.equal(log.write(stop.reason, "takeControl", LATER), notice);
  assert.equal(log.seen(), undefined);
  const lookup = new Error("Lookup failed");
  log.write(new AggregateError([lookup, stop.reason]), "takeControl", LATER);
  assert.equal(log.seen()?.count, 1);
  assert.match(readFileSync(log.file, "utf8"), /Lookup failed/);
  assert.equal(readFileSync(log.file, "utf8").match(/Failed to close tools/g)?.length, 1);
});

void test("an error is written with its time, its kind and its stack, in a folder made for it", () => {
  const file = freshFile();
  const log = errorLog(file);
  const error = new Error("The frame went away");
  assert.deepEqual(log.write(error, "uncaughtException", AT), {
    count: 1,
    first: AT.toISOString(),
    last: AT.toISOString(),
    file,
    written: true,
  });
  const text = readFileSync(file, "utf8");
  assert.ok(text.startsWith("2026-12-04T11:14:03.120Z uncaughtException\n"), text);
  assert.ok(text.includes(String(error.stack)), text);
  assert.ok(text.endsWith("\n\n"), text);
});

void test("a restore undone is told until the person dismisses it, and a CV left behind goes first", () => {
  const log = errorLog(freshFile());
  log.write("The restored workspace is kept", "restoreUndone", AT);
  assert.equal(log.seen()?.restoreUndone, true);
  log.write(new Error("The frame went away"), "uncaughtException", LATER);
  assert.equal(log.seen()?.restoreUndone, true);
  log.write("session/delete", "openCodeCleanup", LATER);
  assert.equal(log.seen()?.openCodeCleanup, true);
  log.dismiss();
  log.write(new Error("The frame went away"), "uncaughtException", LATER);
  assert.equal(log.seen()?.restoreUndone, undefined);
});

void test("a window that came back is told until the person dismisses it, whatever comes after", () => {
  const log = errorLog(freshFile());
  log.write("The window's page ended: crashed", "windowBack", AT);
  log.write(new Error("The frame went away"), "uncaughtException", LATER);
  assert.equal(log.seen()?.windowBack, true);
  log.dismiss();
  log.write(new Error("The frame went away"), "uncaughtException", LATER);
  assert.equal(log.seen()?.windowBack, undefined);
});

void test("Take control and turn cleanup count the same shutdown error once", () => {
  for (const situation of ["close", "two close failures", "lookup and close"]) {
    const log = errorLog(freshFile());
    const failed = new Error("Failed to close tools");
    const close =
      situation === "two close failures"
        ? new AggregateError([failed, new Error("Close failed")])
        : failed;
    const failure =
      situation === "lookup and close"
        ? new AggregateError([new Error("Lookup failed"), close])
        : close;
    const first = log.write(failure, "takeControl", AT);
    assert.deepEqual(log.write(close, "unhandledRejection", LATER), first);
    assert.equal(readFileSync(log.file, "utf8").match(/Failed to close tools/g)?.length, 1);
    assert.equal(log.write(new Error(close.message), "unhandledRejection", LATER).count, 2);
  }
});

void test("late cleanup leaves a dismissed takeover error closed", () => {
  for (const close of [new Error("Close failed"), { code: "CLOSE" }]) {
    const log = errorLog(freshFile());
    log.write(close, "takeControl", AT);
    const before = readFileSync(log.file, "utf8");
    log.dismiss();
    log.write(close, "unhandledRejection", LATER);
    assert.equal(log.seen(), undefined);
    assert.equal(readFileSync(log.file, "utf8"), before);
    assert.equal(log.write(new Error("Next"), "unhandledRejection", LATER).count, 1);
  }
});

void test("an error that comes again adds to the count and keeps the time of the first", () => {
  const file = freshFile();
  const log = errorLog(file);
  log.write(new Error("first"), "uncaughtException", AT);
  const seen = log.write(new Error("second"), "unhandledRejection", LATER);
  assert.deepEqual(seen, {
    count: 2,
    first: AT.toISOString(),
    last: LATER.toISOString(),
    file,
    written: true,
  });
  assert.deepEqual(log.seen(), seen);
  const text = readFileSync(file, "utf8");
  assert.ok(text.indexOf("Error: first") < text.indexOf("Error: second"), text);
  assert.ok(text.includes("2026-12-04T11:18:41.007Z unhandledRejection\n"), text);
});

void test("after Dismiss the app shows none, the next error starts a new count, and the file keeps all", () => {
  const file = freshFile();
  const log = errorLog(file);
  assert.equal(log.seen(), undefined);
  log.write(new Error("before"), "uncaughtException", AT);
  log.dismiss();
  assert.equal(log.seen(), undefined);
  assert.deepEqual(log.write(new Error("after"), "uncaughtException", LATER), {
    count: 1,
    first: LATER.toISOString(),
    last: LATER.toISOString(),
    file,
    written: true,
  });
  const text = readFileSync(file, "utf8");
  assert.ok(text.includes("Error: before") && text.includes("Error: after"), text);
});

void test("a thrown value that is not an Error is written as it is", () => {
  const file = freshFile();
  const log = errorLog(file);
  log.write("a plain string", "unhandledRejection", AT);
  log.write({ code: 7 }, "unhandledRejection", AT);
  const text = readFileSync(file, "utf8");
  assert.ok(text.includes("'a plain string'"), text);
  assert.ok(text.includes("{ code: 7 }"), text);
});

void test("an error the file cannot take is counted, and marked as not written", () => {
  const file = freshFile();
  // A file where the logs folder should be, so the folder cannot be made.
  const logs = join(file, "..");
  mkdirSync(join(logs, ".."), { recursive: true });
  writeFileSync(logs, "");
  const log = errorLog(file);
  assert.deepEqual(log.write(new Error("lost"), "uncaughtException", AT), {
    count: 1,
    first: AT.toISOString(),
    last: AT.toISOString(),
    file,
    written: false,
  });
  rmSync(logs);
  assert.equal(log.write(new Error("kept"), "uncaughtException", LATER).written, true);
  assert.ok(readFileSync(file, "utf8").includes("Error: kept"));
});

void test("a file that would pass its limit moves aside, and a new file starts at the latest", () => {
  const file = freshFile();
  const log = errorLog(file);
  const big = "x".repeat(600_000);
  log.write(new Error(`one ${big}`), "uncaughtException", AT);
  log.write(new Error(`two ${big}`), "uncaughtException", LATER);
  const aside = `${file}.1`;
  assert.ok(readFileSync(aside, "utf8").includes("Error: one"));
  const text = readFileSync(file, "utf8");
  assert.ok(text.startsWith("2026-12-04T11:18:41.007Z uncaughtException\nError: two"), text);
  log.write(new Error(`three ${big}`), "uncaughtException", LATER);
  assert.ok(readFileSync(aside, "utf8").includes("Error: two"));
  assert.ok(!readFileSync(aside, "utf8").includes("Error: one"));
  assert.ok(existsSync(file));
});

void test(
  "two copies of the app that write at once keep every error of both",
  { timeout: 60_000 },
  async () => {
    const file = freshFile();
    const source = pathToFileURL(join(import.meta.dirname, "../../src/main/error-log.ts")).href;
    const script = `const { errorLog } = await import(${JSON.stringify(source)});
    const log = errorLog(${JSON.stringify(file)});
    for (let n = 0; n < 500; n += 1)
      log.write(\`\${process.env.COPY} \${n}.\`, "start", new Date());`;
    // Windows has one copy write at a time, as a file there cannot be emptied and appended to.
    const copies = process.platform === "win32" ? ["a"] : ["a", "b"];
    const ended = copies.map(async (copy) => {
      const env = { ...process.env, COPY: copy };
      const [code] = await once(spawn(process.execPath, ["-e", script], { env }), "exit");
      assert.equal(code, 0);
    });
    await Promise.all(ended);
    const text = readFileSync(file, "utf8");
    const lost = copies.flatMap((copy) =>
      Array.from({ length: 500 }, (_, n) => `'${copy} ${String(n)}.'`).filter(
        (said) => !text.includes(said),
      ),
    );
    assert.deepEqual(lost, []);
  },
);

void test("one error longer than the file's limit keeps its start, so neither file passes it", () => {
  const file = freshFile();
  const log = errorLog(file);
  const huge = "x".repeat(1_500_000);
  for (const [count, at] of [AT, LATER, LATER, LATER].entries()) {
    log.write(new Error(`error ${count} ${huge}`), "uncaughtException", at);
    for (const each of [file, `${file}.1`])
      if (existsSync(each)) assert.ok(statSync(each).size <= 1_000_000, `${each} after ${count}`);
  }
  assert.ok(existsSync(`${file}.1`));
  assert.ok(readFileSync(file, "utf8").includes("Error: error 3 xxx"));
});

void test("a value whose own description throws is still written and counted", () => {
  const file = freshFile();
  const log = errorLog(file);
  const unkind = {
    [inspect.custom]: () => {
      throw new Error("A made-up failure to describe");
    },
  };
  assert.equal(log.write(unkind, "uncaughtException", AT).written, true);
  assert.ok(readFileSync(file, "utf8").includes("2026-12-04T11:14:03.120Z uncaughtException\n"));
});

const throws = () => {
  throw new Error("A made-up failure to read");
};

void test("a value that throws as its prototype or its causes are read is still written and counted", () => {
  const causes = new AggregateError([], "Take control failed");
  Object.defineProperty(causes, "errors", { get: throws });
  const unkind: readonly unknown[] = [new Proxy({}, { getPrototypeOf: throws }), causes];
  for (const kind of ["unhandledRejection", "takeControl"] as const)
    for (const error of unkind) {
      const log = errorLog(freshFile());
      assert.equal(log.write(error, kind, AT).written, true);
      assert.deepEqual([log.seen()?.count, log.recent().length], [1, 1]);
    }
});

void test("the log's folder and files are the person's own to read", () => {
  const file = freshFile();
  const log = errorLog(file);
  log.write(new Error("private"), "uncaughtException", AT);
  assert.equal(statSync(file).mode & 0o777, keptMode(0o600));
  assert.equal(statSync(join(file, "..")).mode & 0o777, keptMode(0o700));
  log.write(new Error(`big ${"x".repeat(1_500_000)}`), "uncaughtException", LATER);
  log.write(new Error(`big ${"x".repeat(1_500_000)}`), "uncaughtException", LATER);
  log.write(new Error(`big ${"x".repeat(1_500_000)}`), "uncaughtException", LATER);
  assert.equal(statSync(`${file}.1`).mode & 0o777, keptMode(0o600));
  assert.equal(statSync(file).mode & 0o777, keptMode(0o600));
});

void test("an OpenCode deletion warning stays until dismissed, even after another error", () => {
  const log = errorLog(freshFile());
  log.write("session/delete", "openCodeCleanup", AT);
  log.write(new Error("second"), "uncaughtException", LATER);
  assert.equal(log.seen()?.openCodeCleanup, true);
  log.dismiss();
  assert.equal(log.seen(), undefined);
});

void test("a model check never hides a deletion warning for application data", () => {
  const log = errorLog(freshFile());
  log.write("session/delete", "openCodeCleanupModels", AT);
  log.write(new Error("second"), "uncaughtException", LATER);
  assert.equal(log.seen()?.openCodeCheckOnly, true);
  log.write("session/delete", "openCodeCleanup", LATER);
  log.write("session/delete", "openCodeCleanupModels", LATER);
  assert.equal(log.seen()?.openCodeCleanup, true);
  assert.equal(log.seen()?.openCodeCheckOnly, undefined);
  log.dismiss();
  log.write("session/delete", "openCodeCleanupModels", LATER);
  assert.equal(log.seen()?.openCodeCheckOnly, true);
});

void test("the last five errors are kept for a report, also once the notice is dismissed", () => {
  const log = errorLog(freshFile());
  assert.deepEqual(log.recent(), []);
  for (const second of [0, 1, 2, 3, 4, 5])
    log.write(new TypeError("Mona Haddad"), "jobAction", new Date(AT.getTime() + second * 1000));
  log.dismiss();
  const recent = log.recent();
  assert.equal(recent.length, 5);
  assert.equal(recent[0]?.at, "2026-12-04T11:14:04.120Z");
  assert.equal(recent[4]?.at, "2026-12-04T11:14:08.120Z");
  assert.deepEqual([recent[0]?.name, recent[0]?.kind], ["TypeError", "jobAction"]);
  assert.ok(!JSON.stringify(recent).includes("Mona"));
});

void test("a report's places are those of the folder the app's files are in", () => {
  const error = new Error("Made-up failure");
  const recent = (app?: string) => {
    const log = errorLog(freshFile(), app);
    log.write(error, "start", AT);
    return log.recent()[0]?.places;
  };
  error.stack = `Error: Made-up failure\n    at run (${pathToFileURL(join(folder, "main.js")).href}:1:2)`;
  assert.deepEqual(recent(folder), ["main.js:1:2"]);
  assert.deepEqual(recent(join(folder, "other")), []);
  assert.deepEqual(recent(), []);
});
