// The rows of the waiting line. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lineRows,
  byLink,
  runningName,
  unreadJobs,
  workingRows,
} from "../../../src/renderer/frame/line-rows.ts";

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
  const line = { running: "1", entries: [entry("2"), entry("3"), entry("4"), entry("9")] };
  assert.deepEqual(
    lineRows(line, known).map(({ role, after, place }) => [role, after, place]),
    [
      ["مهندسة خرائط", "Nimbus Bakery", undefined],
      ["Mapmaker", undefined, 2],
      ["Gardener", undefined, 3],
      ["", undefined, 4],
    ],
  );
  assert.equal(runningName(line, known, "2"), "Nimbus Bakery");
  assert.equal(runningName({ running: null, entries: [] }, known, "2"), undefined);
});

void test("the one at work goes by its role where no company tells the two apart", () => {
  const two = [
    { id: "1", role: "Baker", company: "Nimbus Bakery" },
    { id: "2", role: "Driver", company: "Nimbus Bakery" },
    { id: "3", role: "Mapmaker", company: "" },
  ];
  const at = (running: string) =>
    lineRows({ running, entries: [entry("2")] }, { jobs: two, unread })[0]?.after;
  assert.deepEqual([at("1"), at("3")], ["Baker", "Mapmaker"]);
});

void test("Working on leaves out those in the line, and names an unread job by its link", () => {
  const line = { running: "1", entries: [entry("2"), entry("6", "restart")] };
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
    running: "1",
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
  const rows = lineRows({ running: null, entries: [entry("1"), entry("2"), entry("3")] }, known);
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
  const line = { running: "5", entries: [entry("6"), entry("5"), entry("2")] };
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
  const line = { running: "7", entries: [entry("2"), entry("7")] };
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
