// When a sign-in to Codex is told. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSignInsTold } from "../../src/main/codex-sign-in-told.ts";
import { codex } from "../provider-fixtures.ts";

const BEGAN = ["codex", null, "unchecked"];
const FOUND = ["codex", null, "confirmed"];
const PAGE = { ...codex, accountKind: "chatgpt" } as const;
const KEY = { ...codex, accountKind: "apiKey" } as const;
const NOBODY = { ...codex, state: "signedOut", signedIn: false, accountKind: null } as const;
const FAILED = { ...NOBODY, state: "error" } as const;

function told() {
  const heard: unknown[] = [];
  const signIns = codexSignInsTold(async (...of) => void heard.push(of));
  return { heard, signIns, checks: (found: typeof codex) => signIns.checking(null)(found) };
}

void test("the line hears of a Codex sign-in once a check finds an account of the kind chosen", async () => {
  const { heard, signIns, checks } = told();
  assert.equal(await signIns.ended(null, "chatgpt", "signedIn"), "signedIn");
  assert.deepEqual(heard, [BEGAN]);
  // A check that failed says nothing, and the next one that answers does.
  await checks(FAILED);
  assert.deepEqual(heard, [BEGAN]);
  await checks(PAGE);
  assert.deepEqual(heard, [BEGAN, FOUND]);
  // It is told once.
  await checks(PAGE);
  assert.equal(heard.length, 2);
});

void test("a key that is still there after a sign-in with ChatGPT is no new account", async () => {
  const { heard, signIns, checks } = told();
  await signIns.ended(null, "chatgpt", "signedIn");
  await checks(KEY);
  // Later checks belong to no sign-in any more.
  await checks(PAGE);
  assert.deepEqual(heard, [BEGAN]);
});

void test("a key that was refused or cancelled counts once a check finds it, and a page that was tells nothing", async () => {
  for (const outcome of ["failed", "cancelled"] as const) {
    const { heard, signIns, checks } = told();
    // One that began before the sign-in is of the account that was there.
    const before = signIns.checking(null);
    assert.equal(await signIns.ended(null, "apiKey", outcome), outcome);
    await before(KEY);
    assert.deepEqual(heard, [BEGAN]);
    // Neither is one that began before the next try.
    const between = signIns.checking(null);
    await signIns.ended(null, "apiKey", outcome);
    await between(KEY);
    assert.deepEqual(heard, [BEGAN, BEGAN]);
    await checks(KEY);
    assert.deepEqual(heard, [BEGAN, BEGAN, FOUND]);
    const page = told();
    await page.signIns.ended(null, "chatgpt", outcome);
    await page.checks(PAGE);
    assert.deepEqual(page.heard, []);
  }
  const gone = told();
  await gone.signIns.ended(null, "apiKey", "failed");
  for (const found of [NOBODY, KEY]) await gone.checks(found);
  assert.deepEqual(gone.heard, [BEGAN]);
});
