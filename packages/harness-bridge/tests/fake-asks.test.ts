import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import type { AskPerson, HarnessAsk } from "../src/asks.ts";
import { type FakeAsk, makeAsks } from "../src/fake-asks.ts";

const COMMAND: FakeAsk = {
  method: "item/commandExecution/requestApproval",
  params: { threadId: "t", turnId: "u", itemId: "i", startedAtMs: 0, command: "pwd", cwd: "/run" },
};
const FILES: FakeAsk = {
  method: "item/fileChange/requestApproval",
  params: { threadId: "t", turnId: "u", itemId: "change", startedAtMs: 0 },
  starts: {
    type: "fileChange",
    id: "change",
    changes: [{ path: "/run/notes.md", kind: { type: "add" }, diff: "made up" }],
    status: "inProgress",
  },
};
const never = new AbortController().signal;

/** What each of `asks` was answered, and what the person was shown, who answers as `person` says. */
async function answersTo(
  asks: readonly FakeAsk[],
  person?: AskPerson,
  cued?: (file: string) => Promise<void>,
) {
  const answers: unknown[] = [];
  const shown: HarnessAsk[] = [];
  const watched: AskPerson | undefined =
    person &&
    ((ask, gone, stands) => {
      shown.push(ask);
      return person(ask, gone, stands);
    });
  const heard = async ({ tool, reply }: { tool: string; reply: unknown }) => {
    answers.push([tool, reply]);
  };
  await makeAsks(asks, watched, never, { cwd: "/run", heard, cued });
  return { answers, shown };
}

void test("a scripted request waits for the person and logs what Codex would hear", async () => {
  const { answers, shown } = await answersTo([COMMAND, FILES], async ({ kind }) => ({
    allowed: kind === "files",
  }));
  assert.deepEqual(shown, [
    { kind: "command", command: "pwd", cwd: "/run", access: [] },
    { kind: "files", changes: [{ change: "add", path: "/run/notes.md", diff: "+made up" }] },
  ]);
  assert.deepEqual(answers, [
    [COMMAND.method, { result: { decision: "decline" } }],
    [FILES.method, { result: { decision: "accept" } }],
  ]);
});

void test("a request made at once waits beside the one before it", async () => {
  const first = Promise.withResolvers<{ allowed: boolean }>();
  const { answers, shown } = await answersTo([COMMAND, { ...FILES, atOnce: true }], ({ kind }) => {
    if (kind === "command") return first.promise;
    first.resolve({ allowed: true });
    return Promise.resolve({ allowed: false });
  });
  assert.deepEqual(
    shown.map(({ kind }) => kind),
    ["command", "files"],
  );
  assert.equal(answers.length, 2);
});

void test("a request with a file to wait for is made once the file is there", async () => {
  const cue = Promise.withResolvers<void>();
  const files: string[] = [];
  const later = { ...FILES, atOnce: true, when: "/run/cue" } as const;
  const waiting = Promise.withResolvers<void>();
  const cards: string[] = [];
  const result = answersTo(
    [COMMAND, later],
    async ({ kind }) => {
      cards.push(kind);
      return { allowed: true };
    },
    (file) => {
      files.push(file);
      waiting.resolve();
      return cue.promise;
    },
  );
  await Promise.race([waiting.promise, result]);
  await setImmediate();
  assert.deepEqual(cards, ["command"]);
  cue.resolve();
  const { shown } = await result;
  assert.deepEqual(files, ["/run/cue"]);
  assert.deepEqual(
    shown.map(({ kind }) => kind),
    ["command", "files"],
  );
});

void test("a locked turn's scripted request is refused with no one asked", async () => {
  const { answers } = await answersTo([COMMAND, { method: "account/unknown", params: {} }]);
  assert.deepEqual(answers, [
    [COMMAND.method, { result: { decision: "decline" } }],
    [
      "account/unknown",
      { error: { code: -32601, message: "ApplyCalm answers no account/unknown" } },
    ],
  ]);
});

void test("a stopped turn's scripted request ends with it", async () => {
  const stop = new AbortController();
  let gone: AbortSignal | undefined;
  const waits: AskPerson = (_ask, over) => {
    gone = over;
    stop.abort();
    return new Promise(() => undefined);
  };
  await assert.rejects(makeAsks([COMMAND], waits, stop.signal, { cwd: "/run" }));
  assert.equal(gone?.aborted, true);
});

void test("a scripted request in Claude Code's shape is answered as Claude Code hears it", async () => {
  const input = { command: "pwd" };
  const params = { subtype: "can_use_tool", tool_name: "Bash", tool_use_id: "use", input };
  const { answers, shown } = await answersTo([{ method: "can_use_tool", params }], async () => ({
    allowed: true,
  }));
  assert.deepEqual(shown, [{ kind: "command", command: "pwd", cwd: "/run", access: [] }]);
  const allowed = { behavior: "allow", updatedInput: input, toolUseID: "use" };
  assert.deepEqual(answers, [["can_use_tool", { result: allowed }]]);
});
