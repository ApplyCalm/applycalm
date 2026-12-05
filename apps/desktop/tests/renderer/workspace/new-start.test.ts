// Sending a link from a new application ignores an answer that comes after the person left the
// screen, or after they sent a newer link (Next 45).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StartJobResult } from "../../../src/shared/job.ts";
import { linkStarter } from "../../../src/renderer/workspace/new-start.ts";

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

void test("an answer after the person left opens no workspace and shows no refusal", async () => {
  const first = deferred<StartJobResult>();
  const opened: string[] = [];
  const refused: string[] = [];
  const starter = linkStarter({
    start: () => first.promise,
    open: (id) => opened.push(id),
    refuse: ({ site }) => refused.push(site),
    now: () => new Date("2026-12-05T00:00:00Z"),
  });
  const pending = starter.send("https://orchard-lane.example/jobs/1");
  starter.leave();
  first.resolve({ kind: "started", application: "7" });
  await pending;
  assert.deepEqual(opened, []);
  assert.deepEqual(refused, []);
});

void test("an older answer that comes back after a newer send is ignored", async () => {
  const first = deferred<StartJobResult>();
  const second = deferred<StartJobResult>();
  const queue = [first.promise, second.promise];
  const opened: string[] = [];
  const refused: string[] = [];
  const starter = linkStarter({
    start: () => {
      const next = queue.shift();
      if (next === undefined) throw new Error("unexpected start");
      return next;
    },
    open: (id) => opened.push(id),
    refuse: ({ site }) => refused.push(site),
    now: () => new Date("2026-12-05T00:00:00Z"),
  });
  const p1 = starter.send("https://orchard-lane.example/jobs/1");
  const p2 = starter.send("https://www.linkedin.com/jobs/view/1");
  second.resolve({ kind: "restricted", site: "linkedin.com" });
  await p2;
  first.resolve({ kind: "started", application: "7" });
  await p1;
  assert.deepEqual(opened, []);
  assert.deepEqual(refused, ["linkedin.com"]);
});

void test("a live answer opens the workspace or notes a restricted site", async () => {
  const opened: string[] = [];
  const refused: { readonly link: string; readonly site: string; readonly at: Date }[] = [];
  const at = new Date("2026-12-05T01:02:03Z");
  const starter = linkStarter({
    start: async (sent) =>
      sent.includes("linkedin")
        ? { kind: "restricted", site: "linkedin.com" }
        : { kind: "started", application: "42" },
    open: (id) => opened.push(id),
    refuse: (item) => refused.push(item),
    now: () => at,
  });
  await starter.send("https://orchard-lane.example/jobs/1");
  assert.deepEqual(opened, ["42"]);
  await starter.send("https://www.linkedin.com/jobs/view/9");
  assert.deepEqual(refused, [
    { link: "https://www.linkedin.com/jobs/view/9", site: "linkedin.com", at },
  ]);
});
