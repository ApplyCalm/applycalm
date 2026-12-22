import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seen } from "../src/elements.ts";
import { stillShown } from "../src/refs.ts";

const phone: Seen = { role: "textbox", name: "Number", groups: ["Phone"], beside: "Your number" };
const read = new Map([
  ["e1", phone],
  ["f1e1", phone],
]);

void test("a ref is kept while the page shows the element as the agent read it", () => {
  const now = new Map([...read, ["e2", { role: "button", name: "Next" }] as const]);
  assert.deepEqual(stillShown(read, now, true), read);
});

void test("a ref is dropped once its element is gone or shows another role, name, group or words", () => {
  const others: Seen[] = [
    { ...phone, role: "combobox" },
    { ...phone, name: "Code" },
    { ...phone, groups: ["Passport"] },
    { ...phone, beside: "Your passport number" },
    { ...phone, inList: true },
  ];
  for (const other of others)
    assert.deepEqual([...stillShown(read, new Map([["e1", other]]), true)], []);
  assert.deepEqual([...stillShown(read, new Map(), true)], []);
});

void test("no ref in a frame is kept once a frame holds another document", () => {
  assert.deepEqual([...stillShown(read, read, false)], [["e1", phone]]);
});
