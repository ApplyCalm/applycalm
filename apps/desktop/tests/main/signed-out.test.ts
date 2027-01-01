// Who is signed out, as the checks and the runs tell it to the waiting line. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { watchSignedOut } from "../../src/main/signed-out.ts";
import type { KnownEntry, KnownProviders } from "../../src/shared/known-providers.ts";

const refused = (provider: "codex" | "grok"): KnownEntry => ({
  kind: "refused",
  provider,
  why: "signedOut",
});
const listed: KnownEntry = {
  kind: "cli",
  provider: "grok",
  catalog: { state: "models", models: [{ id: "grok/sample", name: "Sample" }] },
};

void test("the line is looked at once who is signed out is not as before, and at no other answer", () => {
  let known: KnownProviders = [refused("codex")];
  const listeners = new Set<(known: KnownProviders) => void>();
  let looks = 0;
  const stop = watchSignedOut(
    {
      now: () => known,
      hear: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    () => (looks += 1),
  );
  const tells = (...next: KnownEntry[]) => {
    known = next;
    for (const listener of listeners) listener(known);
    return looks;
  };
  assert.equal(tells(refused("codex"), listed), 0);
  assert.equal(tells(listed), 1);
  assert.equal(
    tells({ kind: "cli", provider: "grok", catalog: { state: "signedOut", models: [] } }),
    2,
  );
  assert.equal(tells(refused("grok")), 3);
  stop();
  assert.equal(tells(), 3);
});
