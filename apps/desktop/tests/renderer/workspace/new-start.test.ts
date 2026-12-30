// Sending a link from a new application ignores an answer that comes after the person left the
// screen, or after they sent a newer link (Next 45).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StartJobResult } from "../../../src/shared/job.ts";
import type { StartJob } from "../../../src/shared/shown-agent.ts";
import {
  isNewIn,
  isNewWorkspaceHash,
  linkStarter,
} from "../../../src/renderer/workspace/new-start.ts";

const CODEX = { provider: "codex", model: null } as const;

function deferred<A>() {
  let answer: ((value: A) => void) | undefined;
  const promise = new Promise<A>((resolve) => {
    answer = resolve;
  });
  return {
    promise,
    resolve: (value: A) => {
      if (answer === undefined) throw new Error("deferred not initialized");
      answer(value);
    },
  };
}

void test("an answer after the person left opens no workspace, and still tells that the job started", async () => {
  const first = deferred<StartJobResult>();
  const opened: string[] = [];
  let started = 0;
  const starter = linkStarter({
    start: () => first.promise,
    started: () => (started += 1),
    open: (id) => opened.push(id),
  });
  const pending = starter.send("https://orchard-lane.example/jobs/1", CODEX);
  starter.leave();
  first.resolve({ kind: "started", application: "7" });
  await pending;
  assert.deepEqual(opened, []);
  assert.equal(started, 1);
});

void test("an answer after the route already moved opens no workspace even before leave runs", async () => {
  const first = deferred<StartJobResult>();
  const opened: string[] = [];
  let onPage = true;
  const starter = linkStarter({
    start: () => first.promise,
    open: (id) => opened.push(id),
    stillHere: () => onPage,
  });
  const pending = starter.send("https://orchard-lane.example/jobs/1", CODEX);
  onPage = false;
  first.resolve({ kind: "started", application: "7" });
  await pending;
  assert.deepEqual(opened, []);
});

void test("a second send while the first start is still in flight starts nothing and keeps the first answer", async () => {
  const first = deferred<StartJobResult>();
  const sent: string[] = [];
  const opened: string[] = [];
  const starter = linkStarter({
    start: (link) => {
      sent.push(link);
      return first.promise;
    },
    open: (id) => opened.push(id),
  });
  const p1 = starter.send("https://orchard-lane.example/jobs/1", CODEX);
  const p2 = starter.send("https://orchard-lane.example/jobs/2", CODEX);
  await p2;
  first.resolve({ kind: "started", application: "7" });
  await p1;
  assert.deepEqual(sent, ["https://orchard-lane.example/jobs/1"]);
  assert.deepEqual(opened, ["7"]);
});

void test("a rejected start clears the in-flight lock so a retry can still send", async () => {
  let attempt = 0;
  const opened: string[] = [];
  const starter = linkStarter({
    start: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("IPC failed");
      return { kind: "started", application: "9" };
    },
    open: (id) => opened.push(id),
  });
  await assert.rejects(starter.send("https://orchard-lane.example/jobs/1", CODEX), /IPC failed/);
  await starter.send("https://orchard-lane.example/jobs/2", CODEX);
  assert.deepEqual(opened, ["9"]);
});

void test("a live answer opens the workspace, and text that is no link opens none", async () => {
  const opened: string[] = [];
  const starter = linkStarter({
    start: async (sent) =>
      sent.startsWith("https://") ? { kind: "started", application: "42" } : { kind: "notLink" },
    open: (id) => opened.push(id),
  });
  await starter.send("https://www.linkedin.com/jobs/view/9", CODEX);
  assert.deepEqual(opened, ["42"]);
  await starter.send("Orchard Lane, support engineer", CODEX);
  assert.deepEqual(opened, ["42"]);
});

void test("isNewWorkspaceHash matches only the new-application hashes", () => {
  assert.equal(isNewWorkspaceHash(""), true);
  assert.equal(isNewWorkspaceHash("#"), true);
  assert.equal(isNewWorkspaceHash("#workspace"), true);
  assert.equal(isNewWorkspaceHash("#workspace/new"), true);
  assert.equal(isNewWorkspaceHash("#workspace/new/3"), true);
  assert.equal(isNewWorkspaceHash("#workspace/new/x"), false);
  assert.equal(isNewWorkspaceHash("#settings"), false);
  assert.equal(isNewWorkspaceHash("#workspace/7"), false);
});

void test("the job goes to the AI the page showed, and a changed one is told to the box", async () => {
  const asked: StartJob["to"][] = [];
  const opened: string[] = [];
  const starter = linkStarter({
    start: async (_sent, to) => {
      asked.push(to);
      return "provider" in to && to.provider === "codex"
        ? { kind: "agentChanged" }
        : { kind: "started", application: "8" };
    },
    open: (id) => opened.push(id),
  });
  assert.deepEqual(await starter.send("Orchard Lane, support", CODEX), { reason: "agentChanged" });
  assert.deepEqual(opened, []);
  const pi = { provider: "pi", model: "openai/sample" } as const;
  assert.equal(await starter.send("Orchard Lane, support", pi), undefined);
  assert.deepEqual([asked, opened], [[CODEX, pi], ["8"]]);
});

void test("a start in one job search opens nothing over a new application in another", () => {
  assert.equal(isNewIn("#workspace/new/1", "1"), true);
  assert.equal(isNewIn("#workspace/new/2", "1"), false);
  assert.equal(isNewIn("#workspace/new", "1"), false);
  assert.equal(isNewIn("#workspace/new/1", null), false);
  assert.equal(isNewIn("", null), true);
  assert.equal(isNewIn("#workspace/new", null), true);
  assert.equal(isNewIn("#applications", null), false);
});

void test("links that did not start come back to the box, and the page stays for them", async () => {
  const opened: string[] = [];
  const rest = ["https://orchard-lane.example/jobs/2", "https://orchard-lane.example/jobs/3"];
  const starter = linkStarter({
    start: async () => ({ kind: "someStarted", count: 1, rest }),
    started: () => assert.fail("the pick stands for the rest"),
    open: (id) => opened.push(id),
  });
  assert.deepEqual(await starter.send("three links", CODEX), {
    reason: "someStarted",
    count: 1,
    rest: rest.join("\n"),
  });
  assert.deepEqual(opened, []);
});
