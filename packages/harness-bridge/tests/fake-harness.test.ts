import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { Cause, Effect, Exit, Fiber, Schema } from "effect";
import { CodexGone } from "../src/codex/client.ts";
import { ProviderNotConfirmed } from "../src/codex/lockdown.ts";
import { type FakeEnd, fakeHarness, type FakeReply, withRefs } from "../src/fake-harness.ts";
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

/** What every turn here is given besides its tool server. */
const TURN = {
  cwd: "/stand-in/run",
  prompt: "APPLYCALM_PROMPT",
  compactPrompt: "APPLYCALM_COMPACT_PROMPT",
  task: "APPLYCALM_TASK",
};

/** What a test hears of a fake turn: its task, the agent's words and each call's reply. */
interface Heard {
  readonly told?: (task: string) => Promise<void>;
  readonly said?: HarnessTurn["said"];
  readonly heard?: (reply: FakeReply) => Promise<void>;
  readonly started?: HarnessTurn["started"];
  readonly takesWords?: HarnessTurn["takesWords"];
  /** Stops the turn when its test ends before it. */
  readonly signal?: AbortSignal;
}

/**
 * One turn of `calls` on an import of FILE, ending as `end` says: how it ended, or the error it
 * failed with, and every proposal the tool server passed on.
 */
async function turnOf(
  calls: Parameters<typeof fakeHarness>[0],
  end: FakeEnd = {},
  { told, said, heard, started, takesWords, signal }: Heard = {},
) {
  const received: ImportProposal[] = [];
  const tools = await startImportTools({ files: [FILE], propose: (p) => received.push(p) });
  try {
    const turn: HarnessTurn = {
      ...TURN,
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
      ...(said === undefined ? {} : { said }),
      ...(started === undefined ? {} : { started }),
      ...(takesWords === undefined ? {} : { takesWords }),
    };
    const status = await Effect.runPromise(
      Effect.match(fakeHarness(calls, end, told, heard).runTurn(turn), {
        onFailure: (error) => error,
        onSuccess: (ended) => ended,
      }),
      signal === undefined ? {} : { signal },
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

void test("the fake hands each turn's task to the test that reads what the agent was told", async () => {
  const seen: string[] = [];
  const { status } = await turnOf(
    [],
    {},
    {
      told: async (task) => {
        seen.push(task);
      },
    },
  );
  assert.equal(status, "completed");
  assert.deepEqual(seen, ["APPLYCALM_TASK"]);
});

void test("a fake turn says it started before the agent has the task, and one that fails first never does", async () => {
  const seen: string[] = [];
  const told = async (task: string) => {
    seen.push(task);
  };
  const started = () => {
    seen.push("started");
  };
  assert.equal((await turnOf([], {}, { told, started })).status, "completed");
  const refusal = new ProviderNotConfirmed({ name: null, address: "https://llm.example.com/v1" });
  assert.equal((await turnOf([], { fails: refusal }, { told, started })).status, refusal);
  assert.deepEqual(seen, ["started", "APPLYCALM_TASK"]);
});

void test(
  "a fake turn with reads takes words while it works, and one that ends first leaves them unread",
  { timeout: 20_000 },
  async ({ signal }) => {
    const seen: string[] = [];
    const told = async (task: string) => {
      seen.push(task);
    };
    const { promise: answer, resolve } = Promise.withResolvers<number | undefined>();
    const takesWords: HarnessTurn["takesWords"] = (steer) => resolve(steer("Keep it short."));
    const released = async () => {
      await answer;
    };
    const read = { reads: () => Promise.resolve(), released };
    assert.equal((await turnOf([], read, { told, takesWords, signal })).status, "completed");
    assert.equal(typeof (await answer), "number");
    assert.deepEqual(seen, ["APPLYCALM_TASK", "Keep it short."]);
    const late: Promise<number | undefined>[] = [];
    const never = { reads: () => new Promise<void>(() => {}) };
    await turnOf([], never, { told, signal, takesWords: (steer) => late.push(steer("Too late.")) });
    assert.deepEqual(await Promise.all(late), [undefined]);
    assert.deepEqual(seen, ["APPLYCALM_TASK", "Keep it short.", "APPLYCALM_TASK"]);
  },
);

void test("a fake turn with starts says it started only once starts resolves", async () => {
  const seen: string[] = [];
  const starts = async () => {
    await Promise.resolve();
    seen.push("ready");
  };
  const started = () => {
    seen.push("started");
  };
  assert.equal((await turnOf([], { starts }, { started })).status, "completed");
  assert.deepEqual(seen, ["ready", "started"]);
});

void test("a fake turn stopped while it starts never says it started, though its start ends after", async () => {
  const seen: string[] = [];
  const { promise: asked, resolve: ask } = Promise.withResolvers<void>();
  const { promise: ready, resolve: beReady } = Promise.withResolvers<void>();
  // As a file the start writes is written on after its turn stops.
  const starts = async () => {
    ask();
    await ready;
  };
  const turn: HarnessTurn = {
    ...TURN,
    server: {
      url: "http://127.0.0.1:9/mcp",
      authorization: "Bearer synthetic",
      toolTimeoutSec: 60,
    },
    started: () => {
      seen.push("started");
    },
  };
  const fiber = Effect.runFork(fakeHarness([], { starts }).runTurn(turn));
  await asked;
  await Effect.runPromise(Fiber.interrupt(fiber));
  beReady();
  // The start's end and what follows it run before the next turn of the event loop.
  await nextTurn();
  assert.deepEqual(seen, []);
});

const FailedResult = Schema.Struct({ isError: Schema.Literal(true) });

void test("the fake hands each call's reply, with its tool's name, to the test, refusals too", async () => {
  const replies: FakeReply[] = [];
  const calls = [
    { name: "ac_profile_import_propose", arguments: PROPOSAL },
    { name: "ac_profile_get", arguments: {} },
  ];
  const { status } = await turnOf(
    calls,
    {},
    {
      heard: async (reply) => {
        replies.push(reply);
      },
    },
  );
  assert.equal(status, "completed");
  assert.deepEqual(
    replies.map((reply) => reply.tool),
    ["ac_profile_import_propose", "ac_profile_get"],
  );
  assert.deepEqual(replies[0]?.reply.result, {
    content: [{ type: "text", text: '{"received":true}' }],
    structuredContent: { received: true },
    isError: false,
  });
  // The import's server has no profile tool, so the agent reads an error or a failed result.
  const refused = replies[1]?.reply;
  assert.ok(refused?.error !== undefined || Schema.is(FailedResult)(refused?.result));
});

void test("a fake turn says its words after its calls, as Codex hands on the agent's answer", async () => {
  const said: string[] = [];
  const keep = (words: string) => {
    said.push(words);
    return Promise.resolve();
  };
  const calls = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
  const { status, received } = await turnOf(
    calls,
    { says: "Your CV has one job." },
    { said: keep },
  );
  assert.equal(status, "completed");
  assert.deepEqual(received, [PROPOSAL]);
  assert.deepEqual(said, ["Your CV has one job."]);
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
      ...TURN,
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

void test("a stopped fake turn can hold its end until the test lets it go, as Codex takes a while to exit", async () => {
  const { promise: reached, resolve: reach } = Promise.withResolvers<void>();
  const { promise: asked, resolve: ask } = Promise.withResolvers<void>();
  const { promise: free, resolve: letGo } = Promise.withResolvers<void>();
  const tools = await startImportTools({ files: [FILE], propose: () => reach() });
  try {
    const turn: HarnessTurn = {
      ...TURN,
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const calls = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
    const halted = () => {
      ask();
      return free;
    };
    const fiber = Effect.runFork(fakeHarness(calls, { waits: true, halted }).runTurn(turn));
    await reached;
    const stopped = Effect.runPromise(Fiber.interrupt(fiber));
    // A fake that never asks for its hold ends at once, which the test sees in place of a hang.
    await Promise.race([asked, stopped]);
    assert.equal(fiber.pollUnsafe(), undefined);
    letGo();
    await stopped;
    const exit = await Effect.runPromise(Fiber.await(fiber));
    assert.equal(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause), true);
  } finally {
    await tools.stop();
  }
});

void test("a fake turn that ends by itself asks for no hold", async () => {
  let asked = false;
  const halted = () => {
    asked = true;
    return Promise.resolve();
  };
  const calls = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
  const { status } = await turnOf(calls, { halted });
  assert.equal(status, "completed");
  assert.equal(asked, false);
});

void test("a fake turn can end after its calls once the test releases it, as a turn that ends on cue", async () => {
  const { promise: asked, resolve: ask } = Promise.withResolvers<void>();
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const received: ImportProposal[] = [];
  const tools = await startImportTools({ files: [FILE], propose: (p) => received.push(p) });
  try {
    const turn: HarnessTurn = {
      ...TURN,
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const calls = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
    const waitsForCue = () => {
      ask();
      return released;
    };
    const fiber = Effect.runFork(fakeHarness(calls, { released: waitsForCue }).runTurn(turn));
    // A fake that never asks for its cue ends at once, which the test sees in place of a hang.
    await Promise.race([asked, Effect.runPromise(Fiber.await(fiber))]);
    assert.equal(fiber.pollUnsafe(), undefined);
    assert.deepEqual(received, [PROPOSAL]);
    release();
    assert.equal(await Effect.runPromise(Fiber.join(fiber)), "completed");
    assert.deepEqual(received, [PROPOSAL]);
  } finally {
    await tools.stop();
  }
});

void test("a fake call can wait for the test's cue, so the person acts between two calls", async () => {
  const { promise: asked, resolve: ask } = Promise.withResolvers<string>();
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const answered: string[] = [];
  const tools = await startImportTools({ files: [FILE], propose: () => undefined });
  try {
    const turn: HarnessTurn = {
      ...TURN,
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const call = { name: "ac_profile_import_propose", arguments: PROPOSAL };
    const cued = (file: string) => {
      ask(file);
      return released;
    };
    const calls = [call, { ...call, when: "/made-up/cue" }];
    const heard = async ({ tool }: FakeReply) => void answered.push(tool);
    const fiber = Effect.runFork(fakeHarness(calls, { cued }, undefined, heard).runTurn(turn));
    // A fake that asks for no cue ends at once, which the test sees in place of a hang.
    const first = await Promise.race([asked, Effect.runPromise(Fiber.await(fiber))]);
    assert.equal(first, "/made-up/cue");
    assert.deepEqual(answered, [call.name]);
    release();
    assert.equal(await Effect.runPromise(Fiber.join(fiber)), "completed");
    assert.deepEqual(answered, [call.name, call.name]);
  } finally {
    await tools.stop();
  }
});

void test("a fake turn can fail as Codex fails, before it calls a tool", async () => {
  const refusal = new ProviderNotConfirmed({ name: null, address: "https://llm.example.com/v1" });
  const turn: HarnessTurn = {
    ...TURN,
    server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
  };
  const failed = await Effect.runPromise(
    Effect.flip(fakeHarness([], { fails: refusal }).runTurn(turn)),
  );
  assert.equal(failed, refusal);
});

/** The agent's act that types into the element `ref` names. */
const typeInto = (ref: unknown) => ({
  name: "ac_browser_act",
  arguments: { action: { kind: "type", ref, text: "Maya" } },
});

void test("a fake act names its element by role and name, and takes the ref the turn's latest read gave it", () => {
  const tree = [
    '- textbox "First name *" [ref=f1e7]',
    '- button "Submit application" [ref=f1e20]',
  ].join("\n");
  const named = typeInto({ refOf: { role: "textbox", name: "First name *" } });
  assert.deepEqual(withRefs(named, tree), typeInto("f1e7"));
  // A ref written out, and a call that is no act, go as they are.
  assert.deepEqual(withRefs(typeInto("e3"), tree), typeInto("e3"));
  const read = { name: "ac_browser_snapshot", arguments: {} };
  assert.deepEqual(withRefs(read, tree), read);
  // A script that names an element the read did not show is a mistake of the test's.
  const missing = typeInto({ refOf: { role: "textbox", name: "Phone" } });
  assert.throws(() => withRefs(missing, tree), /no textbox "Phone"/);
});

void test("a fake search turn hands on each search's addresses, then its answer, and calls no tool", async () => {
  const [posting, board] = [
    "https://kestrelmaps.example/careers/frontend-maps",
    "https://jobs.example.com/kestrel-maps/frontend",
  ];
  const heard: unknown[] = [];
  const hear = (value: unknown) => {
    heard.push(value);
    return Promise.resolve();
  };
  // A search turn has no tool server, so the script's calls have nowhere to go.
  const harness = fakeHarness(
    [{ name: "ac_ping", arguments: {} }],
    { finds: [[posting, board], [board]], says: posting },
    hear,
  );
  const status = await Effect.runPromise(
    harness.runSearch({
      ...TURN,
      said: hear,
      found: hear,
    }),
  );
  assert.equal(status, "completed");
  assert.deepEqual(heard, ["APPLYCALM_TASK", [posting, board], [board], posting]);
});

/** A search turn of the fake that makes no call and ends as `end` says. */
const search = (end: FakeEnd) =>
  fakeHarness([], end).runSearch({
    ...TURN,
    found: () => Promise.resolve(),
  });

void test("a fake search turn fails, stops and waits as any fake turn does", async () => {
  const gone = new CodexGone({ message: "Codex stopped." });
  assert.equal(await Effect.runPromise(Effect.flip(search({ fails: gone }))), gone);
  assert.equal(await Effect.runPromise(Effect.flip(search({ stops: gone }))), gone);
  assert.equal(await Effect.runPromise(search({ ended: "interrupted" })), "interrupted");
  const fiber = Effect.runFork(search({ waits: true }));
  await Effect.runPromise(Fiber.interrupt(fiber));
  const exit = await Effect.runPromise(Fiber.await(fiber));
  assert.ok(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause));
});
