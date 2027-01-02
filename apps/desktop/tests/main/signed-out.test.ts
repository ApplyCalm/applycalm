// Who is signed in, as the checks and the runs tell it to the waiting line. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { watchSignIns } from "../../src/main/signed-out.ts";
import type { KnownEntry, KnownProviders } from "../../src/shared/known-providers.ts";

const refused: KnownEntry = { kind: "refused", provider: "grok", why: "signedOut" };
const answer = (state: "models" | "signedOut"): KnownEntry => ({
  kind: "cli",
  provider: "grok",
  catalog: { state, models: state === "models" ? [{ id: "grok/sample", name: "Sample" }] : [] },
});
const pi = (...ids: string[]): KnownEntry => ({
  kind: "pi",
  models: ids.map((id) => ({ id, name: id, reasoningEfforts: [] })),
});

void test("the line is looked at each time an account is signed out, fine or unknown by now", () => {
  let known: KnownProviders = [];
  const listeners = new Set<(known: KnownProviders) => void>();
  let looks = 0;
  const stop = watchSignIns(
    {
      byAge: () => known,
      hear: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    () => (looks += 1),
  );
  const looksAfter = (...next: KnownEntry[]) => {
    known = next;
    const before = looks;
    for (const listener of listeners) listener(known);
    return looks - before;
  };
  // Settings alone can hold a sign-out, which a good answer then ends.
  assert.equal(looksAfter(answer("models")), 1);
  assert.equal(looksAfter(answer("models")), 0);
  assert.equal(looksAfter(answer("signedOut")), 1);
  assert.equal(looksAfter(), 1);
  assert.equal(looksAfter(refused), 1);
  // The key of one company for Pi says nothing of another's.
  assert.equal(looksAfter(refused, pi("openai/sample")), 1);
  assert.equal(looksAfter(refused, pi("openai/sample", "openai/other")), 0);
  assert.equal(looksAfter(refused, pi("openai/sample", "mistral/sample")), 1);
  stop();
  assert.equal(looksAfter(), 0);
});
