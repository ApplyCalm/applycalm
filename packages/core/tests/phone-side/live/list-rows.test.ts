import assert from "node:assert/strict";
import { test } from "node:test";
import { rowsOf } from "../../../src/phone-side/live/list-rows.ts";

const options = [
  { label: "Choose a city", disabled: true },
  { label: "大阪市", disabled: false, group: "Japan" },
  { label: "Kōbe", disabled: false, group: "Japan" },
  { label: "القاهِرة", disabled: false, group: "Egypt" },
  { label: "Other", disabled: false },
];
const list = { id: 1, options, chosen: 2, cut: false };
const told = (typed: string) =>
  rowsOf(list, typed).map((row) =>
    "heading" in row ? `# ${row.heading}` : `${row.at} ${row.label}`,
  );

void test("a list has its headings once, its options in order and the chosen one marked", () => {
  const all = [
    "0 Choose a city",
    "# Japan",
    "1 大阪市",
    "2 Kōbe",
    "# Egypt",
    "3 القاهِرة",
    "4 Other",
  ];
  assert.deepEqual(told(""), all);
  const rows = rowsOf(list, "").flatMap((row) => ("heading" in row ? [] : [row]));
  assert.deepEqual(
    [rows.find(({ chosen }) => chosen)?.at, rows.find(({ disabled }) => disabled)?.at],
    [2, 0],
  );
});

void test("a search finds an option by its letters or its heading, and keeps its place", () => {
  assert.deepEqual(told("kobe"), ["# Japan", "2 Kōbe"]);
  assert.deepEqual(told("القاهرة"), ["# Egypt", "3 القاهِرة"]);
  assert.deepEqual(told(" JAPAN "), ["# Japan", "1 大阪市", "2 Kōbe"]);
  assert.deepEqual(told("Paris"), []);
});
