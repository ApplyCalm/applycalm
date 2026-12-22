import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListedApplication, Status } from "../../../src/shared/applications.ts";
import { workingOnRows, commandOrder } from "../../../src/renderer/frame/working-on.ts";

void test("recent jobs keep their shortcut while the palette is open and refresh on reopen", () => {
  const first = { id: "1", changed: new Date(10) };
  const second = { id: "2", changed: new Date(20) };
  const opened = commandOrder([first, second]);
  assert.deepEqual(opened, [second, first]);
  const newer = { ...first, changed: new Date(30) };
  assert.deepEqual(commandOrder([newer, second], opened), [second, newer]);
  assert.deepEqual(commandOrder([newer], opened), [newer]);
  assert.deepEqual(commandOrder([newer, second]), [newer, second]);
});

// Made-up data only (AGENTS.md, rule 8).
const row = (
  id: string,
  status: Status,
  postingClosedAt: string | null = null,
): ListedApplication => ({
  id,
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  location: null,
  sourceUrl: null,
  route: null,
  status,
  changedAt: "2026-12-03T08:00:00.000Z",
  postingClosedAt,
});

void test("Working on holds the applications the agent works on, in the list's order", () => {
  const rows = [
    row("7", "needsYou"),
    row("6", "applied"),
    row("5", "inProgress"),
    row("4", "inbox"),
    row("3", "ready"),
    row("2", "archived"),
    row("1", "interview"),
  ];
  assert.deepEqual(
    workingOnRows(rows).working.map((job) => job.id),
    ["7", "5", "3"],
  );
});

void test("an application whose posting closed before it was sent leaves Working on", () => {
  const rows = [row("2", "inProgress", "2026-12-02T09:00:00.000Z"), row("1", "needsYou")];
  assert.deepEqual(
    workingOnRows(rows).working.map((job) => job.id),
    ["1"],
  );
});

void test("Settled holds what was settled and what closed, and never one that was sent", () => {
  const rows = [
    row("5", "inProgress"),
    row("4", "ready"),
    row("3", "needsYou", "2026-12-02T09:00:00.000Z"),
    row("2", "applied"),
    row("1", "archived"),
  ];
  const { working, settled } = workingOnRows(rows, new Set(["4", "2", "1"]));
  assert.deepEqual(
    [working.map((job) => job.id), settled.map((job) => job.id)],
    [["5"], ["4", "3"]],
  );
});
