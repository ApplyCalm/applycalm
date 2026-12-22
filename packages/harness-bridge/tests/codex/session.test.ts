import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { Cause, Effect, Exit, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { CodexGone, makeCodexClient } from "../../src/codex/client.ts";
import { lockedAnswer, ProviderNotConfirmed } from "../../src/codex/lockdown.ts";
import { providerAt } from "../../src/codex/provider.ts";
import { PicturesUnsupported } from "../../src/codex/traits.ts";
import {
  CatalogUnread,
  lockThread,
  runTurn,
  type SearchRequest,
  searchThread,
  startLockedCodex,
  startSearchCodex,
  type ThreadRequest,
  turnParamsFor,
  turnStartParams,
} from "../../src/codex/session.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";
import { SEARCH_ANSWER, SEARCH_REQUEST } from "../../scripts/codex/search-run.ts";
import { message, search } from "./items.ts";
import { isGone, until } from "./processes.ts";
import { onSession, readSession, replaySession } from "./replay.ts";

// The thread the record script started, with the stand-in values the recording holds.
const ADDRESS = `http://${STAND_INS.modelHost}/v1`;
const CONFIRMED = Effect.runSync(providerAt({ name: null, address: ADDRESS }));
const THREAD: ThreadRequest = {
  ...REQUEST,
  cwd: `${STAND_INS.root}/run`,
  server: {
    url: `http://${STAND_INS.toolHost}/mcp`,
    authorization: STAND_INS.authorization,
    toolTimeoutSec: 60,
  },
  confirmedProvider: CONFIRMED,
};

// The recording was written only after the record script found every canary out of the model's
// requests. A client that sends anything else, in any order, fails the replay.
void test("a locked thread starts as recorded, and its turn runs ApplyCalm's tool", async () => {
  const status = await onSession(
    "locked-turn",
    (client) =>
      lockThread(client, THREAD).pipe(
        Effect.flatMap((threadId) => runTurn(client, turnStartParams(threadId, STAND_INS.task))),
      ),
    lockedAnswer,
  );
  assert.equal(status, "completed");
});

void test("a turn says once that it starts, on a thread that started, before the agent says a word", async () => {
  const heard: string[] = [];
  const status = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(
          withMessages([message("msg_1", "Your profile holds no phone number.", null)]),
        );
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const ended = yield* runTurn(client, turnStartParams(threadId, STAND_INS.task), {
          started: () => {
            heard.push("started");
          },
          said: (words) => {
            heard.push(words);
            return Promise.resolve();
          },
        });
        yield* replay.finished;
        return ended;
      }),
    ),
  );
  assert.equal(status, "completed");
  assert.deepEqual(heard, ["started", "Your profile holds no phone number."]);
});

// The search thread the record script started: the locked thread without ApplyCalm's server.
const SEARCH: SearchRequest = { ...SEARCH_REQUEST, cwd: THREAD.cwd, confirmedProvider: CONFIRMED };

// scripts/record-search.ts wrote the recording only after Codex offered its own search and none of
// ApplyCalm's tools, and after no canary but the global AGENTS.md reached the model or the search.
void test("a search thread starts as recorded, and its turn gives the address of each result", async () => {
  const found: (readonly string[])[] = [];
  const status = await onSession(
    "search-turn",
    (client) =>
      searchThread(client, SEARCH).pipe(
        Effect.flatMap((threadId) =>
          runTurn(client, turnStartParams(threadId, STAND_INS.task), {
            found: (addresses) => {
              found.push(addresses);
              return Promise.resolve();
            },
          }),
        ),
      ),
    lockedAnswer,
  );
  assert.equal(status, "completed");
  assert.deepEqual(found, [SEARCH_ANSWER.results.map((result) => result.url)]);
});

void test("no thread starts when the person's Codex sends runs to an address they did not confirm", async () => {
  const refused = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(readSession("locked-turn"));
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const confirmedProvider = { ...CONFIRMED, hash: "of-another-address" };
        return yield* Effect.flip(lockThread(client, { ...THREAD, confirmedProvider }));
      }),
    ),
  );
  assert.ok(refused instanceof ProviderNotConfirmed, String(refused));
  assert.equal(refused.address, new URL(ADDRESS).origin);
});

/** The recording, cut off just after Codex answers `turn/start`, as when Codex exits mid-turn. */
function cutAfterTurnStart() {
  const session = readSession("locked-turn");
  const asked = session.findIndex(
    (line) =>
      line.from === "applycalm" && JSON.stringify(line.message).includes('"method":"turn/start"'),
  );
  const sent = session[asked]?.message;
  const id = typeof sent === "object" && sent !== null && "id" in sent ? sent.id : -1;
  const answered = session.findIndex(
    (line, at) =>
      at > asked &&
      line.from === "codex" &&
      typeof line.message === "object" &&
      line.message !== null &&
      "id" in line.message &&
      line.message.id === id,
  );
  assert.ok(answered > asked, "the recording answers turn/start");
  return session.slice(0, answered + 1);
}

void test("a turn fails, and does not wait for ever, when Codex stops before it ends", async () => {
  const stopped = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(cutAfterTurnStart());
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        return yield* Effect.flip(runTurn(client, turnStartParams(threadId, STAND_INS.task)));
      }),
    ),
  );
  assert.ok(stopped instanceof CodexGone, String(stopped));
});

/** The recording, with Codex's `messages` just before the turn ends. */
function withMessages(messages: readonly { from: "codex"; message: unknown }[]) {
  const session = readSession("locked-turn");
  const ended = session.findIndex(({ message: sent }) =>
    JSON.stringify(sent).includes('"method":"turn/completed"'),
  );
  assert.ok(ended > 0, "the recording ends the turn");
  return [...session.slice(0, ended), ...messages, ...session.slice(ended)];
}

void test("the person gets the agent's answers in the turn, and not its commentary while it works", async () => {
  const said: string[] = [];
  const keep = (words: string) => {
    said.push(words);
    return Promise.resolve();
  };
  const status = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(
          withMessages([
            message("msg_1", "I am reading the page.", "commentary"),
            message("msg_2", "The posting asks for five years of support work.", "final_answer"),
            message("msg_3", "  ", null),
            message("msg_4", "This belongs to another turn.", null, "another-turn"),
            message("msg_5", "Your profile holds no phone number.", null),
          ]),
        );
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const ended = yield* runTurn(client, turnStartParams(threadId, STAND_INS.task), {
          said: keep,
        });
        yield* replay.finished;
        return ended;
      }),
    ),
  );
  assert.equal(status, "completed");
  assert.deepEqual(said, [
    "The posting asks for five years of support work.",
    "Your profile holds no phone number.",
  ]);
});

// Codex passes a search's results on as the search service sent them, of kinds it does not name.
// A call that opens a page gets its address from the model, so what it lists is not counted.
void test("the run gets each address a search of the turn lists, and nothing from any other item", async () => {
  const found: (readonly string[])[] = [];
  const posting = "https://jobs.made-up.example/postings/1";
  const careers = "https://made-up.example/careers";
  const opened = "https://opened.made-up.example/";
  const status = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(
          withMessages([
            search([
              { type: "text_result", ref_id: "turn0search0", url: posting },
              { type: "made_up_result", ref_id: "turn0image0" },
              { type: "text_result", ref_id: "turn0search1", url: 7 },
              "made-up",
              { type: "made_up_result", ref_id: "turn0view0", url: careers },
            ]),
            search(null),
            search([]),
            search(
              [{ type: "text_result", url: "https://other.made-up.example/" }],
              "another-turn",
            ),
            message("msg_1", "https://said.made-up.example/", "final_answer"),
            ...[{ type: "openPage", url: opened }, { type: "findInPage", url: opened }, null].map(
              (action) => search([{ type: "text_result", url: opened }], undefined, action),
            ),
            search([{ type: "text_result", url: opened }], undefined, { type: "other" }),
            search([{ type: "text_result", url: careers }]),
          ]),
        );
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const params = turnStartParams(threadId, STAND_INS.task);
        const ended = yield* runTurn(client, params, {
          found: (addresses) => {
            found.push(addresses);
            return Promise.resolve();
          },
        });
        yield* replay.finished;
        return ended;
      }),
    ),
  );
  assert.equal(status, "completed");
  assert.deepEqual(found, [[posting, careers], [careers]]);
});

void test("turn/start carries the person's text alone when they chose no effort or speed", () => {
  assert.deepEqual(turnStartParams("thread-1", "Fill the form."), {
    threadId: "thread-1",
    input: [{ type: "text", text: "Fill the form." }],
  });
});

void test("turn/start carries the effort and speed the person chose", () => {
  const choice = { effort: "max", serviceTier: "priority" };
  assert.deepEqual(turnStartParams("thread-1", "Fill the form.", choice), {
    threadId: "thread-1",
    input: [{ type: "text", text: "Fill the form." }],
    effort: "max",
    serviceTier: "priority",
  });
});

// Made-up bytes (AGENTS.md, rule 8). T3 Code's Codex adapter sends a picture this way.
void test("turn/start carries each picture after the text, as a data URL of its kind", () => {
  const pictures = [
    { kind: "png" as const, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
    { kind: "jpeg" as const, bytes: new Uint8Array([0xff, 0xd8, 0xff]) },
  ];
  assert.deepEqual(turnStartParams("thread-1", "Fill the form.", { effort: "max" }, pictures), {
    threadId: "thread-1",
    input: [
      { type: "text", text: "Fill the form." },
      { type: "image", url: "data:image/png;base64,iVBORw==" },
      { type: "image", url: "data:image/jpeg;base64,/9j/" },
    ],
    effort: "max",
  });
});

void test("a turn's task and pictures go into the turn/start of the thread it runs on", () => {
  const picture = { kind: "png" as const, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };
  const started = { threadId: "thread-1", choice: { effort: "max" } };
  assert.deepEqual(turnParamsFor(started, { task: "Fill the form.", pictures: [picture] }), {
    threadId: "thread-1",
    input: [
      { type: "text", text: "Fill the form." },
      { type: "image", url: "data:image/png;base64,iVBORw==" },
    ],
    effort: "max",
  });
  assert.deepEqual(turnParamsFor(started, { task: "Fill the form." }).input, [
    { type: "text", text: "Fill the form." },
  ]);
});

/**
 * Starts a locked Codex whose catalog prints `catalog`, and notes whether it printed it and whether
 * its app server ran. The made-up program finds its files beside itself, so no path enters the shell.
 */
async function startWithCatalog(catalog: string, start: typeof startLockedCodex) {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-catalog-"));
  try {
    writeFileSync(join(bin, "catalog.txt"), catalog);
    const program = join(bin, "codex");
    writeFileSync(
      program,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        'if [ "$1" = "debug" ]; then cat "$here/catalog.txt" && touch "$here/printed"; exit 0; fi',
        'touch "$here/served"',
        "",
      ].join("\n"),
    );
    chmodSync(program, 0o755);
    const locked = { ...THREAD, cwd: bin, program, env: { PATH: "/usr/bin:/bin" } };
    const ended = await Effect.runPromise(Effect.result(Effect.scoped(start(locked))));
    return {
      ended,
      printed: existsSync(join(bin, "printed")),
      served: existsSync(join(bin, "served")),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

/**
 * Starts a locked run on a made-up Codex whose catalog command hangs, and once that command runs,
 * moves the clock past the time limit or stops the run. The command marks a SIGTERM before it
 * ends, so one that ended by itself cannot pass. Answers how the start ended, once it is gone.
 * It waits in short sleeps: macOS's sh, bash 3.2, can hold a trap until a long `wait` ends.
 */
async function hangOnCatalog(then: "time limit" | "stop") {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-catalog-"));
  try {
    const program = join(bin, "codex");
    writeFileSync(
      program,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        'if [ "$1" = "debug" ]; then',
        "  trap 'touch \"$here/stopped\"; exit 143' TERM",
        '  echo $$ > "$here/pid.part" && mv "$here/pid.part" "$here/pid"',
        "  i=0",
        '  while [ "$i" -lt 300 ]; do /bin/sleep 0.1; i=$((i + 1)); done',
        "  exit 0",
        "fi",
        'touch "$here/served"',
        "",
      ].join("\n"),
    );
    chmodSync(program, 0o755);
    const locked = { ...THREAD, cwd: bin, program, env: { PATH: "/usr/bin:/bin" } };
    const pidFile = join(bin, "pid");
    const ended = await Effect.runPromise(
      Effect.gen(function* () {
        const starting = yield* Effect.forkChild(
          Effect.result(Effect.scoped(startLockedCodex(locked))),
        );
        yield* Effect.promise(() =>
          until(() => existsSync(pidFile) || starting.pollUnsafe() !== undefined),
        );
        yield* then === "time limit" ? TestClock.adjust("15 seconds") : Fiber.interrupt(starting);
        return yield* Fiber.await(starting);
      }).pipe(Effect.provide(TestClock.layer())),
    );
    await until(() => isGone(Number(readFileSync(pidFile, "utf8").trim())));
    return {
      ended,
      stopped: existsSync(join(bin, "stopped")),
      served: existsSync(join(bin, "served")),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

// A Codex that hangs on its catalog must fail the run with a reason, never hold it open.
void describe("Codex catalog startup", { concurrency: true }, () => {
  void test("a picture stops a locked run before the server starts for text-only or empty inputs", async () => {
    await Promise.all(
      [["text"], []].map(async (inputs) => {
        const catalog = JSON.stringify({
          models: [{ slug: THREAD.model, input_modalities: inputs }],
        });
        const { ended, served } = await startWithCatalog(catalog, (run) =>
          startLockedCodex({ ...run, pictures: [{ kind: "png", bytes: new Uint8Array([1]) }] }),
        );
        assert.equal(served, false);
        assert.ok(Result.isFailure(ended) && ended.failure instanceof PicturesUnsupported);
      }),
    );
  });
  void test("a catalog Codex prints that ApplyCalm cannot read fails as unread, and no app server starts", async () => {
    const cases = [startLockedCodex, startSearchCodex].flatMap((start) =>
      ["not a catalog", '{"models": 7}'].map((catalog) => [start, catalog] as const),
    );
    await Promise.all(
      cases.map(async ([start, catalog]) => {
        const { ended, printed, served } = await startWithCatalog(catalog, start);
        assert.equal(printed, true);
        assert.ok(Result.isFailure(ended) && ended.failure instanceof CatalogUnread, String(ended));
        assert.equal(served, false);
      }),
    );
  });
  void test("a catalog Codex does not print in 15 s fails as unread, its command stops, and no app server starts", async () => {
    const { ended, stopped, served } = await hangOnCatalog("time limit");
    const failure =
      Exit.isSuccess(ended) && Result.isFailure(ended.value) ? ended.value.failure : undefined;
    assert.ok(failure instanceof CatalogUnread, String(ended));
    assert.match(failure.message, /^No catalog in 15000 ms$/);
    assert.equal(stopped, true);
    assert.equal(served, false);
  });
  void test("a run stopped while Codex prints its catalog stops the catalog command, and no app server starts", async () => {
    const { ended, stopped, served } = await hangOnCatalog("stop");
    assert.ok(Exit.isFailure(ended) && Cause.hasInterruptsOnly(ended.cause), String(ended));
    assert.equal(stopped, true);
    assert.equal(served, false);
  });
});
