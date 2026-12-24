import assert from "node:assert/strict";
import { test } from "node:test";
import {
  onComputerOnly,
  quiet,
  stopped,
  waitsNow,
} from "../../../src/screens/application/waits.ts";
import { ANSWERED, JOB } from "../../jobs/open-here.ts";

const FREE = { ...ANSWERED, waits: null, busy: false, turn: null, ended: null, retry: null };
const ended = { reason: "stopped" };
const retry = { searchModel: null };

void test("a stop shows once the agent is at rest, and with its Try again", () => {
  assert.equal(stopped(FREE), false);
  assert.equal(stopped({ ...FREE, ended }), true);
  assert.equal(stopped({ ...FREE, retry }), true);
  assert.equal(stopped({ ...FREE, ended, busy: true }), false);
});

void test("what the phone has no card for is left to the computer", () => {
  assert.equal(onComputerOnly(JOB), false);
  assert.equal(onComputerOnly({ ...FREE, waits: "ready" }), false);
  assert.equal(onComputerOnly({ ...FREE, waits: "failed", ended, retry }), false);
  for (const waits of [
    "failed",
    "agent",
    "form",
    "helper",
    "approval",
    "fit",
    "cvChanges",
  ] as const)
    assert.equal(onComputerOnly({ ...FREE, waits, ended }), true, waits);
});

void test("a stop is over once the next turn waits in the line", () => {
  const inLine = { ...FREE, ended, busy: true, inLine: true } as const;
  for (const waits of ["failed", "agent"] as const) {
    const job = { ...inLine, waits };
    assert.deepEqual([waitsNow(job), stopped(job), onComputerOnly(job)], [null, false, false]);
  }
  const form = { ...inLine, waits: "form" } as const;
  assert.deepEqual([waitsNow(form), onComputerOnly(form)], ["form", true]);
});

void test("an application is quiet when nothing waits, runs or has stopped", () => {
  assert.equal(quiet(FREE), true);
  assert.equal(quiet(JOB), false);
  for (const change of [{ waits: "form" }, { busy: true }, { ended }] as const)
    assert.equal(quiet({ ...FREE, ...change }), false);
});
