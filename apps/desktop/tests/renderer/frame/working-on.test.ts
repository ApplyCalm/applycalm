import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListedApplication, Status } from "../../../src/shared/applications.ts";
import { workingOnIds } from "../../../src/renderer/frame/working-on.ts";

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
  assert.deepEqual(workingOnIds(rows), ["7", "5", "3"]);
});

void test("an application whose posting closed before it was sent leaves Working on", () => {
  const rows = [row("2", "inProgress", "2026-12-02T09:00:00.000Z"), row("1", "needsYou")];
  assert.deepEqual(workingOnIds(rows), ["1"]);
});
