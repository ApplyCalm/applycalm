// How a script or a test reads the end of an app it started, on every system.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeOfEnd, LIMIT_SIGNAL } from "../../src/main/limit-end.ts";

void test("a quit that its own limit ended counts as one with 0, on a Mac alone", () => {
  assert.equal(codeOfEnd(null, LIMIT_SIGNAL, "darwin"), 0);
  // No other system has the limit, so there something else sent it.
  for (const system of ["win32", "linux"] as const)
    assert.equal(codeOfEnd(null, LIMIT_SIGNAL, system), null, system);
});

void test("an app that anything else ended keeps the end it had", () => {
  for (const system of ["darwin", "win32", "linux"] as const) {
    assert.equal(codeOfEnd(0, null, system), 0);
    assert.equal(codeOfEnd(3, null, system), 3);
    // macOS ends a program with the first, and a crash has the last two.
    for (const signal of ["SIGKILL", "SIGTERM", "SIGSEGV", "SIGTRAP"] as const)
      assert.equal(codeOfEnd(null, signal, system), null, signal);
  }
});
