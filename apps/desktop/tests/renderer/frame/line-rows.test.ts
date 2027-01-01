// The rows of the waiting line. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  holdersOf,
  lineRows,
  byLink,
  restingAccounts,
  unreadJobs,
  workingRows,
} from "../../../src/renderer/frame/line-rows.ts";
import type { LineRest } from "../../../src/shared/waiting-line.ts";

const jobs = [
  { id: "1", role: "Baker", company: "Nimbus Bakery" },
  { id: "2", role: "مهندسة خرائط", company: "شركة النورس" },
  { id: "3", role: "Mapmaker", company: "" },
  { id: "4", role: "Gardener", company: "Fern & Co" },
  { id: "5", role: "New application", company: "" },
  { id: "6", role: "New application", company: "" },
  { id: "7", role: "New application", company: "" },
];
const unread = unreadJobs(
  [
    { id: "1", role: "Baker", sourceUrl: "https://nimbus.example/jobs/1" },
    { id: "5", role: null, sourceUrl: "https://www.kelp.example/jobs?id=7#apply" },
    { id: "6", role: null, sourceUrl: null },
    { id: "7", role: null, sourceUrl: "https://atlas.example/jobs/7" },
  ],
  [
    { applicationId: "5", name: null },
    { applicationId: "7", name: "The map shop" },
  ],
);
const known = { jobs, unread };
const entry = (application: string, why: "turn" | "forms" | "restart" = "turn", room = true) => ({
  application,
  why,
  room,
});

void test("the next one says which it starts after, and those behind it their place", () => {
  const line = { running: ["1"], entries: [entry("2"), entry("3"), entry("4"), entry("9")] };
  assert.deepEqual(
    lineRows(line, known).map(({ role, after, place }) => [role, after, place]),
    [
      ["مهندسة خرائط", "Nimbus Bakery", undefined],
      ["Mapmaker", undefined, 2],
      ["Gardener", undefined, 3],
      ["", undefined, 4],
    ],
  );
});

const rests = (cli: "claude" | undefined, at = "2026-12-30T15:00:00.000Z"): LineRest => ({
  agent: {
    account: null,
    model: null,
    effort: null,
    serviceTier: null,
    accountName: null,
    ...(cli === undefined ? {} : { cli }),
  },
  at,
  told: true,
});

void test("the next to start is the first whose agent has some of its limit left", () => {
  const entries = [{ ...entry("2"), rests: rests("claude") }, entry("3"), entry("4")];
  assert.deepEqual(
    lineRows({ running: ["1"], entries }, known).map(({ after, place, rests: limit }) => [
      after,
      place,
      limit !== undefined,
    ]),
    [
      [undefined, undefined, true],
      ["Nimbus Bakery", undefined, false],
      [undefined, 3, false],
    ],
  );
});

void test("each account at its limit is told once, by the first that waits for it", () => {
  const at = "2026-12-30T18:00:00.000Z";
  const entries = [
    { ...entry("2"), rests: rests(undefined, at) },
    { ...entry("3"), first: true as const, rests: rests("claude") },
    { ...entry("4"), rests: rests(undefined, at) },
    entry("5"),
    // One with no room for its page waits for that first.
    { ...entry("6", "forms", false), rests: rests("claude") },
  ];
  assert.deepEqual(
    restingAccounts({ entries }).map(({ id, rests: one, startsNow }) => [
      id,
      one.agent.cli,
      "at" in one ? one.at : undefined,
      startsNow,
    ]),
    [
      ["2", undefined, at, true],
      ["3", "claude", "2026-12-30T15:00:00.000Z", false],
    ],
  );
  assert.deepEqual(restingAccounts({ entries: [entry("5")] }), []);
});

void test("the one at work goes by its role where no company tells the two apart", () => {
  const two = [
    { id: "1", role: "Baker", company: "Nimbus Bakery" },
    { id: "2", role: "Driver", company: "Nimbus Bakery" },
    { id: "3", role: "Mapmaker", company: "" },
  ];
  const at = (...running: string[]) =>
    lineRows({ running, entries: [entry("2")] }, { jobs: two, unread })[0]?.after;
  assert.deepEqual([at("1"), at("3")], ["Baker", "Mapmaker"]);
  // Nobody knows which of several is over first.
  assert.deepEqual([at("1", "3"), at()], [undefined, undefined]);
});

/** Which of two rows says that it is the next, beside those at work. */
const next = (...running: string[]) =>
  lineRows({ running, entries: [entry("2"), entry("3")] }, known).map((row) => row.next);

void test("beside several at work, or one with no name, one row says that it is the next", () => {
  assert.deepEqual(next("1", "4"), [true, undefined]);
  assert.deepEqual(next("9"), [true, undefined]);
  // It names the one it starts after, and with none at work it is about to start.
  assert.deepEqual(next("1"), [undefined, undefined]);
  assert.deepEqual(next(), [undefined, undefined]);
});

void test("one that waits for its website names the one at work there, and lets others pass", () => {
  const site = { ...entry("2"), why: "site", first: true } as const;
  const line = {
    running: ["1", "4"],
    entries: [{ ...site, beside: "4" }, { ...site, application: "3", beside: "9" }, entry("5")],
  };
  assert.deepEqual(
    lineRows(line, known).map(({ why, after, place }) => [why, after, place]),
    [
      ["site", "Fern & Co", undefined],
      ["site", undefined, undefined],
      ["turn", undefined, undefined],
    ],
  );
});

const starts = (...entries: Parameters<typeof lineRows>[0]["entries"]) =>
  lineRows({ running: ["1"], entries }, known).map((row) => row.starts);

void test("a press starts an entry now, or next where it waits still, and the first has none", () => {
  const waits = { ...entry("2"), first: true } as const;
  const behind = { ...entry("3"), first: true } as const;
  assert.deepEqual(starts(waits, behind), [undefined, "next"]);
  assert.deepEqual(starts(entry("2"), entry("3")), ["now", "now"]);
  // One from before a restart starts nothing by itself, wherever it stands.
  assert.deepEqual(starts({ ...waits, why: "restart" }), ["next"]);
  // The first one at a usage limit rests until the person starts it all the same.
  assert.deepEqual(starts({ ...waits, rests: rests(undefined) }, behind), ["next", "next"]);
  assert.deepEqual(starts({ ...behind, room: false }, { ...behind, room: false }), [
    undefined,
    undefined,
  ]);
});

void test("one whose account has nobody signed in rests as one at a limit does", () => {
  const { agent } = rests("claude");
  const out = { agent, signedOut: true } as const;
  const waits = { ...entry("2"), first: true as const, rests: out };
  assert.deepEqual(starts(waits, { ...entry("3"), first: true }), ["next", "next"]);
  const entries = [
    waits,
    { ...entry("3"), rests: out },
    { ...entry("4"), rests: rests(undefined) },
  ];
  assert.deepEqual(
    restingAccounts({ entries }).map(({ id, startsNow }) => [id, startsNow]),
    [
      ["2", false],
      ["4", true],
    ],
  );
  assert.deepEqual(
    lineRows({ running: ["1"], entries: [waits, entry("3")] }, known).map(({ after }) => after),
    [undefined, "Nimbus Bakery"],
  );
});

void test("one whose website is in use only moves to the front, as others can pass it", () => {
  const site = { ...entry("3"), why: "site", beside: "1", first: true } as const;
  assert.deepEqual(starts({ ...entry("2"), first: true }, site), [undefined, "front"]);
  assert.deepEqual(starts(site), [undefined]);
});

void test("Working on leaves out those in the line, and names an unread job by its link", () => {
  const line = { running: ["1"], entries: [entry("2"), entry("6", "restart")] };
  const names = (now: typeof line | undefined) =>
    workingRows(jobs, now, unread).map(({ id, role }) => [id, role]);
  assert.deepEqual(names(line), [
    ["1", "Baker"],
    ["3", "Mapmaker"],
    ["4", "Gardener"],
    ["5", "kelp.example/jobs?id=7"],
    ["7", "The map shop"],
  ]);
  assert.equal(names(undefined).length, jobs.length);
});

void test("none waits for an application that starts nothing until the person asks", () => {
  const line = {
    running: ["1"],
    entries: [entry("2", "restart"), entry("3"), entry("4", "forms", false)],
  };
  assert.deepEqual(
    lineRows(line, known).map(({ why, after, place, room }) => [why, after, place, room]),
    [
      ["restart", undefined, undefined, true],
      ["turn", "Nimbus Bakery", undefined, true],
      ["forms", undefined, undefined, false],
    ],
  );
});

void test("a step up or down goes one place, and none leads past an end", () => {
  const rows = lineRows({ running: [], entries: [entry("1"), entry("2"), entry("3")] }, known);
  assert.deepEqual(
    rows.map(({ up, down }) => [up, down]),
    [
      [undefined, { before: "3" }],
      [{ before: "1" }, { before: null }],
      [{ before: "2" }, undefined],
    ],
  );
});

void test("an application whose job the agent has not read goes by its link", () => {
  const line = { running: ["5"], entries: [entry("6"), entry("5"), entry("2")] };
  assert.deepEqual(
    lineRows(line, known).map(({ role, after }) => [role, after]),
    [
      ["New application", "kelp.example/jobs?id=7"],
      ["kelp.example/jobs?id=7", undefined],
      ["مهندسة خرائط", undefined],
    ],
  );
});

void test("one the person named goes by their name everywhere", () => {
  const line = { running: ["7"], entries: [entry("2"), entry("7")] };
  assert.deepEqual(
    lineRows(line, known).map(({ role, after }) => [role, after]),
    [
      ["مهندسة خرائط", "The map shop"],
      ["The map shop", undefined],
    ],
  );
});

void test("jobs the agent has not read go by their links in the list too", () => {
  assert.deepEqual(
    byLink(jobs, unread).map(({ role }) => role),
    [
      "Baker",
      "مهندسة خرائط",
      "Mapmaker",
      "Gardener",
      "kelp.example/jobs?id=7",
      "New application",
      "The map shop",
    ],
  );
  assert.deepEqual(byLink(jobs, undefined), jobs);
});

void test("those with an open page go by their company, with the role where two share it, the ready ones first", () => {
  const held = [
    ...jobs.slice(0, 4).map((job) => ({ ...job, status: "needsYou" as const })),
    { id: "8", role: "Botanist", company: "Fern & Co", status: "ready" as const },
    { id: "5", role: "New application", company: "" },
  ];
  const others = { jobs: held, unread: new Map([["5", "kelp.example/jobs?id=7"]]) };
  assert.deepEqual(holdersOf({ holders: ["2", "3", "4", "8", "5", "99"] }, others), [
    { id: "8", name: "Fern & Co", role: "Botanist" },
    { id: "2", name: "شركة النورس" },
    { id: "3", name: "Mapmaker" },
    { id: "4", name: "Fern & Co", role: "Gardener" },
    { id: "5", name: "kelp.example/jobs?id=7" },
  ]);
});
