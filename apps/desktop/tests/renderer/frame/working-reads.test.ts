import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListedApplication } from "../../../src/shared/applications.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import type { WaitingLine } from "../../../src/shared/waiting-line.ts";
import { workingReads, type Working } from "../../../src/renderer/frame/working-reads.ts";
import { at, run, view } from "../workspace/fill-view.ts";

const row = (id: string): ListedApplication => ({ ...view([]).application, id });
const rows = [row("1"), row("2"), row("3")];
const empty: WaitingLine = { running: [], pages: 0, entries: [] };
const lists = (applications = rows, line: WaitingLine | null = empty) =>
  Promise.resolve({ rows: applications, threads: [], searches: [], ...(line && { line }) });

function history() {
  const requests: string[] = [];
  const kept: Working[] = [];
  const jobs = new Map<string, () => Promise<JobView>>();
  const reads = workingReads(
    "New application",
    async (id) => {
      requests.push(id);
      return jobs.get(id)?.() ?? { ...view([]), application: row(id) };
    },
    (result) => kept.push(result),
  );
  return { ...reads, jobs, latest: () => kept.at(-1), take: () => requests.splice(0), kept };
}

void test("each notification reads only that job, even when the timestamp is unchanged", async () => {
  const { read, jobs, latest, take } = history();
  await read(lists());
  assert.deepEqual(take(), ["1", "2", "3"]);
  const site: FeedEvent = {
    kind: "site",
    at: at(1),
    domain: "example.test",
    address: "https://example.test",
  };
  jobs.set("2", async () => ({ ...view([run([site])]), application: row("2") }));
  await read(lists(rows.toReversed()), { job: "2" });
  assert.deepEqual(take(), ["2"]);
  const shown = latest()?.workingOn;
  assert.deepEqual(
    shown?.map(({ id }) => id),
    ["3", "2", "1"],
  );
  assert.equal(shown?.[1]?.waiting, "site");
  assert.equal(
    shown?.some((job) => "feed" in job || "runs" in job),
    false,
  );
  await read(lists());
  assert.deepEqual(take(), ["1", "2", "3"]);
});

void test("two changes in flight both reach the latest list and a late read cannot undo them", async () => {
  const { read, take, latest, jobs, kept, stop } = history();
  await read(lists());
  take();
  const older = Promise.withResolvers<JobView>();
  const started = Promise.withResolvers<void>();
  jobs.set("1", () => {
    started.resolve();
    return older.promise;
  });
  const first = read(lists(), { job: "1" });
  await started.promise;
  assert.deepEqual(take(), ["1"]);
  jobs.set("1", async () => ({ ...view([], { working: true }), application: row("1") }));
  const newer = read(lists(), { job: "2" });
  await newer;
  assert.deepEqual(take(), ["1", "2"]);
  older.resolve({ ...view([]), application: row("1") });
  await first;
  assert.equal(kept.length, 2);
  await read(lists(), { job: "3" });
  assert.deepEqual(take(), ["3"]);
  const job = latest()?.workingOn[0];
  assert.ok(job && "agentDriving" in job && job.agentDriving);
  const last = read(lists(), { job: "1" });
  stop();
  await last;
  assert.equal(kept.length, 3);
});

void test("a superseded list never starts more job reads, even after leaving the page", async () => {
  const { read, take, stop } = history();
  await read(lists());
  take();
  const slow = Promise.withResolvers<Awaited<ReturnType<typeof lists>>>();
  const first = read(slow.promise, { job: "1" });
  await read(lists(), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
  slow.resolve(await lists([row("4")]));
  await first;
  assert.deepEqual(take(), []);
  const last = read(lists(), { job: "1" });
  stop();
  await last;
  assert.deepEqual(take(), []);
});

void test("a change to the line, a removed job or a copy cannot leave a stale next step", async () => {
  const { read, take, latest } = history();
  await read(lists());
  take();
  const line: WaitingLine = {
    running: ["1"],
    pages: 1,
    entries: [{ application: "2", why: "turn", room: true }],
  };
  await read(lists(rows, line), { job: "4" });
  assert.deepEqual(take(), ["1", "2"]);
  await read(lists([row("1"), row("3")]), { job: "4" });
  assert.deepEqual(take(), ["1"]);
  assert.deepEqual(
    latest()?.workingOn.map(({ id }) => id),
    ["1", "3"],
  );
  const family = [{ ...row("1"), family: "1" }, { ...row("2"), family: "1" }, row("3")];
  await read(lists(family), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
  await read(lists(family), { job: "1" });
  assert.deepEqual(take(), ["1", "2"]);
  await read(lists(), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
  await read(lists([{ ...row("1"), changedAt: at(4) }, row("2"), row("3")]), { job: "3" });
  assert.deepEqual(take(), ["1", "3"]);
});

void test("only the affected family refreshes, even if a member is archived or removed", async () => {
  const { read, take, latest } = history();
  const copies = [
    { ...row("1"), family: "1" },
    { ...row("2"), family: "1" },
    { ...row("3"), family: "3" },
    { ...row("4"), family: "3" },
  ];
  await read(lists(copies));
  assert.deepEqual(take(), ["1", "2", "3", "4"]);
  await read(lists(copies), { job: "1" });
  assert.deepEqual(take(), ["1", "2"]);
  const archived: ListedApplication = { ...row("5"), family: "3", status: "archived" };
  await read(lists([...copies, archived]), { job: "5" });
  assert.deepEqual(take(), ["3", "4"]);
  await read(lists([...copies, archived]), { job: "5" });
  assert.deepEqual(take(), ["3", "4"]);
  await read(lists(copies), { job: "5" });
  assert.deepEqual(take(), ["3", "4"]);
  await read(lists(copies), "searches");
  assert.deepEqual(take(), []);
  assert.deepEqual(
    latest()?.workingOn.map(({ id }) => id),
    ["1", "2", "3", "4"],
  );
});

void test("the browser and next step move with the agent and the waiting line", async () => {
  const { read, jobs, latest } = history();
  const handoff: FeedEvent = {
    kind: "handoff",
    at: at(3),
    reason: "button_needs_human",
    message: "Press Next and hand the tab back.",
  };
  const before = { ...view([run([handoff])]), application: row("1") };
  jobs.set("1", async () => before);
  await read(lists());
  assert.equal(latest()?.workingOn[0]?.waiting, "form");
  jobs.set("1", async () => ({ ...before, waitsInLine: true }));
  jobs.set("2", async () => ({ ...view([], { working: true }), application: row("2") }));
  const line: WaitingLine = {
    running: ["2"],
    pages: 1,
    entries: [{ application: "1", why: "turn", room: true }],
  };
  await read(lists(rows, line), { job: "3" });
  assert.equal(latest()?.workingOn[0]?.waiting, undefined);
  const working = latest()?.workingOn[1];
  assert.ok(working && "agentDriving" in working && working.agentDriving);
  jobs.set("1", async () => before);
  jobs.delete("2");
  await read(lists(), { job: "3" });
  assert.equal(latest()?.workingOn[0]?.waiting, "form");
  const stopped = latest()?.workingOn[1];
  assert.ok(stopped && "agentDriving" in stopped && !stopped.agentDriving);
});

void test("a failed read shows the saved status and the next refresh tries the job again", async () => {
  const { read, take, jobs, latest } = history();
  const waiting: ListedApplication[] = [{ ...row("1"), status: "needsYou" }, row("2")];
  jobs.set("1", async () => {
    throw new Error("A CV is missing");
  });
  await read(lists(waiting));
  assert.equal(latest()?.workingOn[0]?.waiting, "savedStatus");
  assert.deepEqual(take(), ["1", "2"]);
  jobs.delete("1");
  await read(lists(waiting), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
  assert.equal(latest()?.workingOn[0]?.waiting, undefined);
  await read(lists(waiting, null), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
  await read(lists(waiting), { job: "2" });
  assert.deepEqual(take(), ["1", "2"]);
});
