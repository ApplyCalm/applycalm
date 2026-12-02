import assert from "node:assert/strict";
import { test } from "node:test";
import { Cause, Effect, Exit, Fiber } from "effect";
import { CodexGone } from "../src/codex/client.ts";
import { ProviderNotConfirmed } from "../src/codex/lockdown.ts";
import { type FakeEnd, fakeHarness } from "../src/fake-harness.ts";
import type { HarnessTurn } from "../src/harness.ts";
import type { ImportProposal } from "../src/tools/import.ts";
import { startImportTools } from "../src/tools/server.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILE = "rana-support.pdf";
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: ["orchard"],
    },
  ],
  entries: [
    {
      id: "orchard",
      type: "role",
      org: "Orchard Lane",
      title: "Support engineer",
      startDate: "2021",
      endDate: null,
      bullets: ["Answered billing questions for 2,000 shops."],
      skills: ["Writing"],
      files: [FILE],
    },
  ],
};

/**
 * One turn of `calls` on an import of FILE, ending as `end` says: how it ended, or the error it
 * failed with, and every proposal the tool server passed on.
 */
async function turnOf(calls: Parameters<typeof fakeHarness>[0], end: FakeEnd = {}) {
  const received: ImportProposal[] = [];
  const tools = await startImportTools({ files: [FILE], propose: (p) => received.push(p) });
  try {
    const turn: HarnessTurn = {
      cwd: "/stand-in/run",
      prompt: "APPLYCALM_PROMPT",
      compactPrompt: "APPLYCALM_COMPACT_PROMPT",
      task: "APPLYCALM_TASK",
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const status = await Effect.runPromise(
      Effect.match(fakeHarness(calls, end).runTurn(turn), {
        onFailure: (error) => error,
        onSuccess: (ended) => ended,
      }),
    );
    return { status, received };
  } finally {
    await tools.stop();
  }
}

void test("the fake harness calls ApplyCalm's tools over the run's server, as Codex does", async () => {
  const { status, received } = await turnOf([
    { name: "ac_profile_import_propose", arguments: PROPOSAL },
  ]);
  assert.equal(status, "completed");
  assert.deepEqual(received, [PROPOSAL]);
});

void test("a proposal the tool refuses reaches nothing, and the turn still ends", async () => {
  const unread = { ...PROPOSAL, cvs: [{ ...PROPOSAL.cvs[0], file: "other.pdf" }] };
  const { status, received } = await turnOf([
    { name: "ac_profile_import_propose", arguments: unread },
  ]);
  assert.equal(status, "completed");
  assert.deepEqual(received, []);
});

void test("a turn with no tool call ends with nothing handed back", async () => {
  const { status, received } = await turnOf([]);
  assert.equal(status, "completed");
  assert.deepEqual(received, []);
});

void test("a fake turn can stop as Codex stops mid-turn, after its calls reached the tools", async () => {
  const stopped = new CodexGone({ message: "Codex stopped" });
  const { status, received } = await turnOf(
    [{ name: "ac_profile_import_propose", arguments: PROPOSAL }],
    { stops: stopped },
  );
  assert.equal(status, stopped);
  assert.deepEqual(received, [PROPOSAL]);
});

void test("a fake turn can wait after its calls until it is stopped, as a turn at work", async () => {
  const { promise: reached, resolve } = Promise.withResolvers<void>();
  const received: ImportProposal[] = [];
  const propose = (proposal: ImportProposal) => {
    received.push(proposal);
    resolve();
  };
  const tools = await startImportTools({ files: [FILE], propose });
  try {
    const turn: HarnessTurn = {
      cwd: "/stand-in/run",
      prompt: "APPLYCALM_PROMPT",
      compactPrompt: "APPLYCALM_COMPACT_PROMPT",
      task: "APPLYCALM_TASK",
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const calls = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
    const fiber = Effect.runFork(fakeHarness(calls, { waits: true }).runTurn(turn));
    await reached;
    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromise(Fiber.await(fiber));
    assert.equal(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause), true);
    assert.deepEqual(received, [PROPOSAL]);
  } finally {
    await tools.stop();
  }
});

void test("a fake turn can fail as Codex fails, before it calls a tool", async () => {
  const refusal = new ProviderNotConfirmed({ name: null, address: "https://llm.example.com/v1" });
  const turn: HarnessTurn = {
    cwd: "/stand-in/run",
    prompt: "APPLYCALM_PROMPT",
    compactPrompt: "APPLYCALM_COMPACT_PROMPT",
    task: "APPLYCALM_TASK",
    server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
  };
  const failed = await Effect.runPromise(
    Effect.flip(fakeHarness([], { fails: refusal }).runTurn(turn)),
  );
  assert.equal(failed, refusal);
});
