import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredApplication } from "@applycalm/core/applications";
import { listedOf } from "../../src/main/applications-view.ts";
import { storedStatus } from "../../src/main/listed-status.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: StoredApplication = {
  id: 7,
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Remote",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "needs_you",
  route: "employer_site",
  language: "en",
  postingState: "open",
  postingClosedAt: null,
  createdAt: "2026-12-02T09:30:00.000Z",
  updatedAt: "2026-12-02T10:30:00.000Z",
};

void test("a row carries the job, its route and status in the page's words, and its last change", () => {
  assert.deepEqual(listedOf(KESTREL), {
    id: "7",
    company: "Kestrel Maps",
    role: "Frontend Engineer, Maps",
    location: "Remote",
    sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
    route: "site",
    status: "needsYou",
    changedAt: "2026-12-02T10:30:00.000Z",
    postingClosedAt: null,
  });
});

void test("each status and route has its word on the page", () => {
  const statuses = [
    ["inbox", "inbox"],
    ["in_progress", "inProgress"],
    ["needs_you", "needsYou"],
    ["ready", "ready"],
    ["applied", "applied"],
    ["interview", "interview"],
    ["offer", "offer"],
    ["archived", "archived"],
  ] as const;
  for (const [stored, shown] of statuses)
    assert.equal(listedOf({ ...KESTREL, status: stored }).status, shown);
  const routes = [
    ["employer_site", "site"],
    ["board_form", "board"],
    ["board_only", "board"],
    ["email", "email"],
    [null, null],
  ] as const;
  for (const [stored, shown] of routes)
    assert.equal(listedOf({ ...KESTREL, route: stored }).route, shown);
});

void test("each status the page sends is the one its row shows", () => {
  const statuses = [
    "inbox",
    "in_progress",
    "needs_you",
    "ready",
    "applied",
    "interview",
    "offer",
    "archived",
  ] as const;
  for (const stored of statuses)
    assert.equal(storedStatus(listedOf({ ...KESTREL, status: stored }).status), stored);
});

void test("a job not read yet keeps its empty facts, and a closed posting its date", () => {
  const unread = { ...KESTREL, company: null, roleTitle: null, location: null };
  const row = listedOf({ ...unread, postingState: "closed", postingClosedAt: "2026-12-01" });
  assert.deepEqual([row.company, row.role, row.location], [null, null, null]);
  assert.equal(row.postingClosedAt, "2026-12-01");
});
