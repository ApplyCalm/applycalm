import assert from "node:assert/strict";
import { test } from "node:test";
import { EntryKeptOut } from "@applycalm/core/cvs";
import { CodexGone } from "@applycalm/harness-bridge/codex/client";
import { ModelNotInCatalog, ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { Effect, Fiber } from "effect";
import {
  AccountFolderChanged,
  AccountRemoved,
  CodexHomeChanged,
} from "../../src/main/codex-accounts.ts";
import { UnusableHome } from "../../src/main/codex-sessions.ts";
import { stoppedFor, turnEnd } from "../../src/main/job-turn-end.ts";
import { SignInLocked } from "../../src/main/sign-in-file.ts";

// Made-up data only (AGENTS.md, rule 8).
const ended = (turn: Effect.Effect<string, unknown>) => Effect.runPromiseExit(turn);

void test("a task blocked by a CV exclusion ends with a reason and no private details", async () => {
  const exit = await ended(
    Effect.promise<string>(() => Promise.reject(new EntryKeptOut({ id: 7 }))),
  );
  assert.deepEqual(turnEnd(exit), {
    state: "failed",
    note: { kind: "ended", reason: "excludedCv" },
  });
});

void test("a text-only Pi model offers the picture recovery action", async () => {
  const { PiFailure } = await import("@applycalm/harness-bridge/pi/harness");
  const exit = await ended(Effect.fail(new PiFailure({ step: "pictures" })));
  assert.deepEqual(turnEnd(exit), {
    state: "failed",
    note: { kind: "ended", reason: "picturesUnsupported" },
  });
});

void test("a saved TinyFish key has a separate explanation from a missing API key", async () => {
  const { AcpFailure } = await import("@applycalm/harness-bridge/opencode/harness");
  const exit = await ended(Effect.fail(new AcpFailure({ step: "tinyfish" })));
  assert.deepEqual(turnEnd(exit), {
    state: "failed",
    note: { kind: "ended", reason: "tinyfishKey" },
  });
});

void test("a turn that completes ends the run with no note", async () => {
  assert.deepEqual(turnEnd(await ended(Effect.succeed("completed"))), { state: "ended" });
});

void test("a turn Codex ends another way fails the run, as stopped", async () => {
  assert.deepEqual(turnEnd(await ended(Effect.succeed("interrupted"))), {
    state: "failed",
    note: { kind: "ended", reason: "stopped" },
  });
});

void test("a turn Codex ended as failed fails the run with what Codex said of why", async () => {
  const said = "Selected model is at capacity. Please try a different model.";
  assert.deepEqual(turnEnd(await ended(Effect.fail(new CodexTurnFailed({ message: said })))), {
    state: "failed",
    note: { kind: "ended", reason: "codexError", said },
  });
});

void test("a turn that reached the person's usage limit says so, with the reset it named", async () => {
  const { PiFailure } = await import("@applycalm/harness-bridge/pi/harness");
  const { AcpFailure } = await import("@applycalm/harness-bridge/opencode/harness");
  const { CliFailure } = await import("@applycalm/harness-bridge/cli/provider");
  const limit = { said: "You've hit your usage limit.", resetsAt: "2026-12-03T17:00:00.000Z" };
  const failures = [
    new CodexTurnFailed({ message: limit.said, limit }),
    new CliFailure({ provider: "claude", step: "turn", limit }),
    new AcpFailure({ step: "prompt", limit }),
    new PiFailure({ step: "prompt", limit }),
  ];
  for (const failure of failures)
    assert.deepEqual(turnEnd(await ended(Effect.fail(failure))), {
      state: "failed",
      note: { kind: "ended", reason: "usageLimit", ...limit },
    });
  const silent = new CliFailure({ provider: "grok", step: "turn", limit: { said: "Too many" } });
  assert.deepEqual(turnEnd(await ended(Effect.fail(silent))), {
    state: "failed",
    note: { kind: "ended", reason: "usageLimit", said: "Too many" },
  });
});

void test("each of Codex's refusals fails the run with its reason, as CV import names it", async () => {
  const reasons = await Promise.all(
    [
      new CodexSignedOut({ inFile: true }),
      new SignInLocked(),
      new CodexNotFound({ message: "spawn codex ENOENT" }),
      new CodexGone({ message: "Codex stopped" }),
      new CodexHomeChanged({ home: "/made-up/side" }),
      new UnusableHome(),
      new AccountFolderChanged(),
      new AccountRemoved(),
    ]
      .map((error) => ended(Effect.fail(error)))
      .map(async (exit) => turnEnd(await exit)),
  );
  assert.deepEqual(reasons, [
    { state: "failed", note: { kind: "ended", reason: "signedOut" } },
    { state: "failed", note: { kind: "ended", reason: "signInLocked" } },
    { state: "failed", note: { kind: "ended", reason: "codexMissing" } },
    { state: "failed", note: { kind: "ended", reason: "stopped" } },
    { state: "failed", note: { kind: "ended", reason: "homeChanged" } },
    { state: "failed", note: { kind: "ended", reason: "folderUnusable" } },
    { state: "failed", note: { kind: "ended", reason: "accountFolderChanged" } },
    { state: "failed", note: { kind: "ended", reason: "accountRemoved" } },
  ]);
});

void test("a locked turn whose model is not in Codex's own list fails the run, saying so (Question 105)", async () => {
  const missing = new ModelNotInCatalog({ model: "made-up-local-model" });
  assert.deepEqual(turnEnd(await ended(Effect.fail(missing))), {
    state: "failed",
    note: { kind: "ended", reason: "modelNotListed" },
  });
});

void test("another provider fails the run with its address, and the provider to confirm", async () => {
  const provider = { name: "example", address: "https://llm.example", hash: "made-up" };
  assert.deepEqual(turnEnd(await ended(Effect.fail(new ProviderNotConfirmed(provider)))), {
    state: "failed",
    note: { kind: "provider", provider: "https://llm.example" },
    provider,
  });
});

void test("a provider whose address ApplyCalm cannot tell fails the run with a question for each run", async () => {
  const provider = { name: "corp", address: null, service: "Amazon Bedrock", hash: "made-up" };
  assert.deepEqual(turnEnd(await ended(Effect.fail(new ProviderNotConfirmed(provider)))), {
    state: "failed",
    note: { kind: "provider", provider: "Amazon Bedrock", eachTime: true },
    provider,
  });
});

void test("a changed ChatGPT address fails the run with it, and it goes with the provider to confirm", async () => {
  const provider = { name: null, address: null, backend: "https://chatgpt.made-up.example/" };
  assert.deepEqual(turnEnd(await ended(Effect.fail(new ProviderNotConfirmed(provider)))), {
    state: "failed",
    note: { kind: "provider", provider: provider.backend },
    provider,
  });
});

const interrupted = async () => {
  const fiber = Effect.runFork(Effect.never);
  await Effect.runPromise(Fiber.interrupt(fiber));
  return Effect.runPromise(Fiber.await(fiber));
};

void test("the person's Stop ends the run, and the feed says the person stopped it", async () => {
  assert.deepEqual(turnEnd(await interrupted(), "byPerson"), {
    state: "ended",
    note: { kind: "ended", reason: "byPerson" },
  });
});

// An older build reads the mark as a plain Stop, as it ignores fields it doesn't know.
void test("a job link's turn the person's Send it stopped ends as their Stop, marked as sent", async () => {
  assert.deepEqual(turnEnd(await interrupted(), "sentForm"), {
    state: "ended",
    note: { kind: "ended", reason: "byPerson", sentForm: true },
  });
});

void test("the person's Take control ends the run, and the feed says they took it", async () => {
  assert.deepEqual(turnEnd(await interrupted(), "tookControl"), {
    state: "ended",
    note: { kind: "ended", reason: "tookControl" },
  });
});

void test("a turn stopped as its posting closed ends the run, with the closing as its note", async () => {
  assert.deepEqual(turnEnd(await interrupted(), "postingClosed"), {
    state: "ended",
    note: { kind: "ended", reason: "postingClosed" },
  });
});

void test("a turn the app stopped for another one fails the run, as stopped", async () => {
  assert.deepEqual(turnEnd(await interrupted()), {
    state: "failed",
    note: { kind: "ended", reason: "stopped" },
  });
});

void test("an error of the app's own is not a reason, and rises", async () => {
  const own = new Error("the app's own mistake");
  assert.throws(() => turnEnd(Effect.runSyncExit(Effect.fail(own))), own);
  assert.throws(() => turnEnd(Effect.runSyncExit(Effect.die(own))), own);
});

// The tools end a turn whose page is off the public web, and the harness may finish or fail
// before the stop reaches it, as a call that stop cut off fails (Question 77).
for (const { what, reason } of [
  { what: "the tools ended off the public web", reason: "notPublic" },
  { what: "the tools ended as its page crashed", reason: "tabCrashed" },
] as const)
  void test(`a turn ${what} ends the run with that note, whatever its harness did after`, async () => {
    const note = { state: "ended", note: { kind: "ended", reason } };
    const exits = [
      await interrupted(),
      await ended(Effect.succeed("completed")),
      await ended(Effect.fail(new Error("socket hang up"))),
    ];
    assert.deepEqual(
      exits.map((exit) => turnEnd(exit, reason)),
      [note, note, note],
    );
    // An error of the app's own still rises.
    const own = new Error("the app's own mistake");
    assert.throws(() => turnEnd(Effect.runSyncExit(Effect.die(own)), reason), own);
  });

void test("a start on another application keeps who stopped a turn first, and a direct stop names itself", () => {
  // One the person stopped, took over, the posting watch or the tools ended keeps that reason.
  for (const had of [
    "byPerson",
    "tookControl",
    "postingClosed",
    "notPublic",
    "tabCrashed",
  ] as const)
    assert.equal(stoppedFor(had, "otherApplication"), had);
  assert.equal(stoppedFor(undefined, "otherApplication"), "otherApplication");
  assert.equal(stoppedFor("otherApplication", "byPerson"), "byPerson");
  assert.equal(stoppedFor(undefined, "tookControl"), "tookControl");
});

void test("a turn ended by force is kept as the person's Stop, marked as forced", async () => {
  const exit = await ended(Effect.interrupt);
  assert.deepEqual(turnEnd(exit, "forced"), {
    state: "ended",
    note: { kind: "ended", reason: "byPerson", forced: true },
  });
  for (const had of [undefined, "byPerson", "otherApplication"] as const)
    assert.equal(stoppedFor(had, "forced"), "forced");
  // A force stop only helps along what ended the turn, which the person still has to read.
  for (const had of [
    "sentForm",
    "tookControl",
    "notPublic",
    "tabCrashed",
    "postingClosed",
  ] as const)
    assert.equal(stoppedFor(had, "forced"), had);
  assert.equal(stoppedFor("forced", "otherApplication"), "forced");
  // A phone's Stop, or a move out of work, while the forced turn still ends.
  assert.equal(stoppedFor("forced", "byPerson"), "forced");
});

void test("a turn its tools ended keeps that reason when it is stopped again before it is over", () => {
  // Its stop waits for Codex to exit, so the person's Stop, their Take control or the posting
  // watch can come before the turn is over, and a call the stop cut off may fail.
  for (const by of ["byPerson", "tookControl", "otherApplication"] as const)
    for (const had of ["notPublic", "tabCrashed"] as const) assert.equal(stoppedFor(had, by), had);
  // A posting that closed meanwhile wins, as Try again starts no turn for it (council of
  // off-web-ends).
  for (const had of ["notPublic", "tabCrashed"] as const)
    assert.equal(stoppedFor(had, "postingClosed"), "postingClosed");
});

void test("a turn whose posting closed keeps that reason when it is stopped again before it is over", () => {
  // Try again starts no turn for a closed posting, so a later Stop or Take control must not offer
  // one, and a call its stop cut off failing is no error of Codex's (council of off-web-ends).
  for (const by of [
    "byPerson",
    "tookControl",
    "otherApplication",
    "notPublic",
    "tabCrashed",
  ] as const)
    assert.equal(stoppedFor("postingClosed", by), "postingClosed");
});

// The posting may close while the tools' stop off the public web waits for Codex to exit, so the
// harness may finish or fail as a call that stop cut off fails (council of off-web-ends).
void test("a turn stopped as its posting closed ends the run with that note, whatever its harness did after", async () => {
  const closed = { state: "ended", note: { kind: "ended", reason: "postingClosed" } };
  const exits = [
    await ended(Effect.succeed("completed")),
    await ended(Effect.fail(new CodexTurnFailed({ message: "The tool call was cut off" }))),
    await ended(Effect.fail(new Error("socket hang up"))),
  ];
  assert.deepEqual(
    exits.map((exit) => turnEnd(exit, "postingClosed")),
    [closed, closed, closed],
  );
  const own = new Error("the app's own mistake");
  assert.throws(() => turnEnd(Effect.runSyncExit(Effect.die(own)), "postingClosed"), own);
});

void test("a failed OpenCode deletion explains why the next turn stopped", async () => {
  const { AcpFailure } = await import("@applycalm/harness-bridge/opencode/harness");
  const exit = await ended(Effect.fail(new AcpFailure({ step: "cleanup" })));
  assert.deepEqual(turnEnd(exit), {
    state: "failed",
    note: { kind: "ended", reason: "openCodeCleanup" },
  });
});

void test("Pi explains a refused level in the job instead of sending the person to Settings", async () => {
  const { PiFailure } = await import("@applycalm/harness-bridge/pi/harness");
  const exit = await ended(Effect.fail(new PiFailure({ step: "effort" })));
  assert.deepEqual(turnEnd(exit), {
    state: "failed",
    note: { kind: "ended", reason: "piEffort" },
  });
});

void test("a tool and OpenCode explain a refused level in the job", async () => {
  const { CliFailure } = await import("@applycalm/harness-bridge/cli/provider");
  const { AcpFailure } = await import("@applycalm/harness-bridge/opencode/harness");
  for (const [failure, reason] of [
    [new CliFailure({ provider: "grok", step: "effort" }), "cliEffort"],
    [new AcpFailure({ step: "effort" }), "openCodeEffort"],
  ] as const)
    assert.deepEqual(turnEnd(await ended(Effect.fail(failure))), {
      state: "failed",
      note: { kind: "ended", reason },
    });
});

// The app's quit stops the turn, whichever way its harness goes down (ROADMAP, Phase 2).
void test("a turn the app quit on is marked as cut off, with whose tab it was", async () => {
  const exits = [
    await interrupted(),
    await ended(Effect.succeed("interrupted")),
    await ended(Effect.fail(new CodexGone({ message: "Codex stopped" }))),
  ];
  for (const closedOn of ["agent", "person"] as const)
    for (const exit of exits)
      assert.deepEqual(turnEnd(exit, undefined, closedOn), {
        state: "failed",
        note: { kind: "ended", reason: "stopped", cutOff: closedOn },
      });
});

void test("a turn that finished or that the person stopped keeps its own end through a quit", async () => {
  assert.deepEqual(turnEnd(await ended(Effect.succeed("completed")), undefined, "agent"), {
    state: "ended",
  });
  assert.deepEqual(turnEnd(await interrupted(), "byPerson", "agent"), {
    state: "ended",
    note: { kind: "ended", reason: "byPerson" },
  });
});
