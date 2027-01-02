// What the last answers say of who is signed in, on made-up tools in a temporary folder.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexEntry } from "../../src/main/known-entries.ts";
import { showsSignIn, troubleIn } from "../../src/shared/known-providers.ts";
import type { CodexOverview } from "../../src/shared/settings-info.ts";
import { codex } from "../provider-fixtures.ts";
import { computer, grok, names } from "./known-computer.ts";

void test("a check that failed leaves known that nobody was signed in, until one answers", () => {
  const { start } = computer("failed-check");
  const store = start();
  const out: CodexOverview = { ...codex, state: "signedOut", signedIn: false };
  const says = () => store.now().map((entry) => troubleIn(entry) ?? "nothing");
  store.asking("codex")(codexEntry(null, out));
  store.asking("codex")(codexEntry(null, { ...out, state: "error" }));
  assert.deepEqual(says(), ["nothing", "signedOut"]);
  // One more that fails changes nothing of it.
  store.asking("codex")(codexEntry(null, { ...out, state: "error" }));
  assert.ok(says().includes("signedOut"));
  store.asking("codex")(codexEntry(null, codex));
  assert.deepEqual(says(), ["nothing"]);
  // A list of models that could not be read again keeps it too, and drops a list alone.
  store.asking("grok")({ ...grok, catalog: { state: "signedOut", models: [] } });
  store.forget("grok", "cli");
  assert.deepEqual(names(store), ["codex own", "models grok"]);
  store.asking("grok")(grok);
  store.forget("grok", "cli");
  assert.deepEqual(names(store), ["codex own"]);
});

void test("a Codex whose models could not be read is signed in all the same", () => {
  const { start } = computer("models-failed");
  const store = start();
  const out: CodexOverview = { ...codex, state: "signedOut", signedIn: false };
  store.asking("codex")(codexEntry(null, out));
  // Codex had named the account before its list of models failed.
  store.asking("codex")(codexEntry(null, { ...codex, state: "error", signedIn: true }));
  assert.deepEqual(
    store.byAge().map((entry) => [troubleIn(entry), showsSignIn(entry)]),
    [[undefined, true]],
  );
});

void test("the newest word of each account stands last, also at the next start", () => {
  const { start } = computer("newest-last");
  const store = start();
  store.asking("grok")(grok);
  store.asking("codex")(codexEntry(null, codex));
  store.asking("grok")(grok);
  const { length } = store.now();
  for (const known of [store, start()]) {
    const [older, newer] = known.byAge().map((entry) => entry.kind);
    assert.deepEqual([length, older, newer], [2, "codex", "cli"]);
  }
  // A count goes on over the starts, so what comes next is newer than all before.
  const next = start();
  next.asking("codex")(codexEntry(null, codex));
  assert.equal(next.byAge().at(-1)?.kind, "codex");
});

void test("a sign-in no check answered for drops what was fine, and one that was confirmed what was not", () => {
  const { start } = computer("unchecked");
  const store = start();
  const out = { ...grok, catalog: { state: "signedOut", models: [] } } as const;
  store.asking("grok")(out);
  store.signInChanged("grok", null, "unchecked");
  assert.deepEqual(names(store), ["models grok"]);
  store.signInChanged("grok", null, "confirmed");
  assert.deepEqual(names(store), []);
  store.asking("grok")(grok);
  store.signInChanged("grok", null, "confirmed");
  assert.deepEqual(names(store), ["models grok"]);
  store.signInChanged("grok", null, "unchecked");
  assert.deepEqual(names(store), []);
});

void test("a run refused while a check was under way is the newer word of the two", () => {
  const { start } = computer("refused-meanwhile");
  const store = start();
  const told = store.asking("grok");
  store.running("grok", null).refused("signedOut");
  told(grok);
  assert.deepEqual(
    store.byAge().map((entry) => entry.kind),
    ["cli", "refused"],
  );
});
