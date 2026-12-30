// What the row of a started job says of its application. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startedRow } from "../../../src/renderer/find/started-row.ts";
import type { Listed } from "../../../src/renderer/preview/model.ts";

const at = (id: string, given: Partial<Listed> = {}): Listed => ({
  id,
  role: `Engineer ${id}`,
  company: "Kestrel Maps",
  status: "inProgress",
  changed: new Date("2026-12-28T09:00:00.000Z"),
  ...given,
});
const line = {
  running: ["1"],
  pages: 0,
  entries: [{ application: "2", why: "turn" as const, room: true }],
};

void test("one the agent works on says so, and the next one says that it waits in line", () => {
  const frame = { workingOn: [at("1"), at("2")], line };
  assert.equal(startedRow("1", frame)?.agent, "works");
  assert.deepEqual(startedRow("2", frame)?.agent, { why: "turn", room: true });
});

void test("one that waits on the person says for what, and one that is done says its status", () => {
  const asks = at("3", { waiting: "site", status: "needsYou" });
  const frame = { workingOn: [at("1"), asks], settled: [at("4", { status: "applied" })], line };
  assert.deepEqual(
    [startedRow("3", frame)?.waiting, startedRow("3", frame)?.agent],
    ["site", undefined],
  );
  assert.equal(startedRow("4", frame)?.status, "applied");
  assert.equal(startedRow("9", frame), undefined);
});
