// The address the person types stays while the tab moves, unless it is the address they sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NO_DRAFT,
  opened,
  typed,
  tabMoved,
} from "../../../src/renderer/workspace/address-draft.ts";

const SENT = "https://orchard-lane.example/jobs/7";

void test("an address sent and opened gives way to the tab's next address", () => {
  const draft = opened(typed(NO_DRAFT, SENT), SENT, false);
  assert.deepEqual(tabMoved(draft), NO_DRAFT);
});

void test("a draft typed while an address was being sent stays when that address opens", () => {
  const sending = typed(NO_DRAFT, SENT);
  const draft = opened(typed(sending, "https://orchard-lane.example/apply"), SENT, false);
  assert.equal(tabMoved(draft).typed, "https://orchard-lane.example/apply");
});

void test("a draft typed after the sent address opened stays when the tab moves", () => {
  const draft = typed(
    opened(typed(NO_DRAFT, SENT), SENT, false),
    "https://orchard-lane.example/apply",
  );
  assert.equal(tabMoved(draft).typed, "https://orchard-lane.example/apply");
});

void test("a draft nothing sent stays while the tab moves", () => {
  const draft = typed(NO_DRAFT, "orchard");
  assert.deepEqual(tabMoved(tabMoved(draft)), draft);
});

// Found by the council on #112: an address that redirects at once moves the tab before the send
// answers, and the tab shows no later address to give way to.
void test("an address sent whose tab moved before the send answered gives way at once", () => {
  assert.deepEqual(opened(typed(NO_DRAFT, SENT), SENT, true), NO_DRAFT);
});

void test("a draft typed while the sent address redirected stays", () => {
  const sending = typed(NO_DRAFT, SENT);
  const draft = opened(typed(sending, "https://orchard-lane.example/apply"), SENT, true);
  assert.equal(draft.typed, "https://orchard-lane.example/apply");
});
