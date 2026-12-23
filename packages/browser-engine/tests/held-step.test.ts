// What a failed read of the form typed in last tells (ARCHITECTURE §4.4, layer 3). The hold of a real
// tab is tested in apps/desktop/tests/e2e/typed-sends.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { unlessGone } from "../src/held-step.ts";

const [open, closed] = [() => true, () => false];
const fails = () => Promise.reject(new Error("It could not be read"));

void test("a form whose page is still there but can't be read holds all its page sends", async () => {
  assert.equal(await unlessGone(fails, () => Promise.resolve(true), open), null);
});

void test("a form whose page is gone holds nothing", async () => {
  assert.equal(await unlessGone(fails, fails, open), undefined);
});

void test("a form read over a connection that closed since holds all its page sends", async () => {
  assert.equal(await unlessGone(fails, fails, closed), null);
});
