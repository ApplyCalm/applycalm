// When a sign-in to Codex is told. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSignInTold } from "../../src/main/codex-sign-in-told.ts";
import { codex } from "../provider-fixtures.ts";

function told() {
  const heard: unknown[] = [];
  const steps = codexSignInTold(async (...of) => void heard.push(of), null);
  return { heard, steps };
}

void test("the line hears of a Codex sign-in only once the check found an account", async () => {
  const { heard, steps } = told();
  assert.equal(await steps.ended("signedIn", "chatgpt"), "signedIn");
  assert.deepEqual(heard, [["codex", null, "unchecked"]]);
  const out = { ...codex, state: "signedOut", signedIn: false } as const;
  assert.equal(await steps.checked(out), out);
  await steps.checked({ ...codex, state: "error", signedIn: false });
  assert.equal(heard.length, 1);
  await steps.checked({ ...codex, signedIn: true });
  assert.deepEqual(heard.at(-1), ["codex", null, "confirmed"]);
});

void test("a refused key frees nothing, though Codex may have kept it, and a cancelled page tells nothing", async () => {
  const key = told();
  assert.equal(await key.steps.ended("failed", "apiKey"), "failed");
  assert.deepEqual(key.heard, [["codex", null, "unchecked"]]);
  const page = told();
  await page.steps.ended("cancelled", "chatgpt");
  await page.steps.ended("failed", "chatgpt");
  assert.deepEqual(page.heard, []);
});
