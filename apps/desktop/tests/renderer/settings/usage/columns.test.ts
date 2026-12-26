// The columns of the Usage page's chart, each with the part of every provider in it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { columnsOf } from "../../../../src/renderer/settings/usage/columns.ts";
import { bucketsOf, groupsOf } from "../../../../src/renderer/settings/usage/figures.ts";
import type { UsageRow } from "../../../../src/shared/usage.ts";

const NOW = new Date(2026, 11, 10, 12);
const row = (day: number, provider: UsageRow["provider"], input: number): UsageRow => ({
  turn: `${provider}-${day}`,
  at: new Date(2026, 11, day, 9).toISOString(),
  provider,
  account: null,
  work: "application",
  application: 7,
  model: "made-up",
  input,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
  reasoning: 0,
  costUsd: null,
  credits: null,
  ownKey: false,
});

void test("each day holds its sum and the parts of the providers used in it", () => {
  const rows = [row(10, "codex", 5), row(10, "pi", 7), row(9, "codex", 3)];
  const providers = groupsOf(rows, [], "provider", "tokens");
  const columns = columnsOf(bucketsOf(7, NOW), providers, []);
  assert.deepEqual(
    columns.map(({ figures }) => figures.tokens),
    [null, null, null, null, null, 3, 12],
  );
  const last = columns.at(-1)?.parts.map(({ of, figures }) => [of.provider, figures.tokens]);
  assert.deepEqual(last, [
    ["codex", 5],
    ["pi", 7],
  ]);
  assert.deepEqual(columns[0]?.parts, []);
});

void test("a provider left out is in no column", () => {
  const rows = [row(10, "codex", 5), row(10, "pi", 7)];
  const providers = groupsOf(rows, [], "provider", "tokens");
  const counted = providers.filter(({ of }) => of.provider !== "pi");
  assert.equal(columnsOf(bucketsOf(7, NOW), counted, []).at(-1)?.figures.tokens, 5);
});

void test("the chart reads each timestamp once and puts a boundary in the next column", () => {
  let reads = 0;
  const at = (ms: number, input: number) => ({
    ...row(input, "codex", input),
    get at() {
      reads += 1;
      return new Date(ms).toISOString();
    },
  });
  const buckets = bucketsOf(90, NOW);
  const first = buckets.at(0);
  const last = buckets.at(-1);
  assert.ok(first && last);
  const rows = [
    at(last.to, 1),
    at(first.to, 2),
    at(first.from, 3),
    at(first.from - 1, 4),
    at(last.to - 1, 5),
    at(first.to - 1, 6),
  ];
  const providers = groupsOf(rows, [], "provider", "tokens");
  reads = 0;
  const totals = columnsOf(buckets, providers, []).map(({ figures }) => figures.tokens);
  assert.deepEqual(
    totals.filter((total) => total !== null),
    [9, 2, 5],
  );
  assert.equal(totals.at(-1), 5);
  assert.equal(reads, rows.length);
});
