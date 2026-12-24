// What a turn may still do once its agent looked at another application (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DelegateInput, HelperRunner } from "@applycalm/harness-bridge/tools/helpers";
import { afterLook, helpersAfterLook } from "../../src/main/turn-looks.ts";

void test("after a look, a scroll and the page's own links are refused, and what a card shows is not", () => {
  const unseen = [
    { kind: "scroll", direction: "down" },
    { kind: "snapshot-link", ref: "e1" },
    { kind: "site-home", address: "https://harbor-grid.example" },
  ] as const;
  const asked = [
    { kind: "job-link" },
    { kind: "confirmed-form" },
    { kind: "type", ref: "e1", text: "Mira" },
    { kind: "click", ref: "e2" },
  ] as const;
  for (const move of unseen) {
    assert.equal(
      afterLook(() => false, move),
      undefined,
    );
    assert.deepEqual(
      afterLook(() => true, move),
      { refused: "looked_at_others" },
    );
  }
  for (const move of asked)
    assert.equal(
      afterLook(() => true, move),
      undefined,
    );
});

void test("after a look, a helper starts on the turn's own provider and model alone", async () => {
  const started: DelegateInput[] = [];
  const base: HelperRunner = {
    delegate: async (input) => {
      started.push(input);
      return { ok: true, taskId: 1, status: "working" };
    },
    status: async () => ({ ok: false, message: "No such task." }),
  };
  let looks = false;
  const helpers = helpersAfterLook(base, () => looks);
  const task = "Check this draft.";
  const other = { task, harness: "claude" } as const;
  assert.equal((await helpers.delegate(other)).ok, true);
  looks = true;
  for (const input of [other, { task, model: "another-model" }]) {
    const came = await helpers.delegate(input);
    assert.ok(!came.ok);
    assert.match(came.message, /only on your own provider and model/);
  }
  assert.equal((await helpers.delegate({ task })).ok, true);
  assert.deepEqual(started, [other, { task }]);
});
