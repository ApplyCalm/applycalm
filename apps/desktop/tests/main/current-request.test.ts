// Whether a request stands once turns of its own and of other applications began since.
import assert from "node:assert/strict";
import { test } from "node:test";
import { latestRequest } from "../../src/main/current-request.ts";

const runs = () => ({ control: new Map(), sent: new Map(), driven: new Map() });

void test("a turn of another application brings back no request that was overtaken", () => {
  for (const lined of [true, false]) {
    const { stillCurrent, takes } = latestRequest(runs(), lined);
    const current = stillCurrent(1);
    assert.equal(current(), true);
    takes({ application: 1, continuing: true });
    assert.equal(current(), false);
    takes({ application: 2, continuing: false });
    assert.equal(current(), false, lined ? "beside others" : "with one tab for all");
  }
});

void test("a turn of another application takes over a request only where no line is", () => {
  for (const lined of [true, false]) {
    const { stillCurrent, takes } = latestRequest(runs(), lined);
    const current = stillCurrent(1);
    takes({ application: 2, continuing: false });
    assert.equal(current(), lined);
  }
});
