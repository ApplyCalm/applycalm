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
  const draft = opened(typed(NO_DRAFT, SENT), SENT);
  assert.deepEqual(tabMoved(draft), NO_DRAFT);
});

void test("a draft typed while an address was being sent stays when that address opens", () => {
  const sending = typed(NO_DRAFT, SENT);
  const draft = opened(typed(sending, "https://orchard-lane.example/apply"), SENT);
  assert.equal(tabMoved(draft).typed, "https://orchard-lane.example/apply");
});

void test("a draft typed after the sent address opened stays when the tab moves", () => {
  const draft = typed(opened(typed(NO_DRAFT, SENT), SENT), "https://orchard-lane.example/apply");
  assert.equal(tabMoved(draft).typed, "https://orchard-lane.example/apply");
});

void test("a draft nothing sent stays while the tab moves", () => {
  const draft = typed(NO_DRAFT, "orchard");
  assert.deepEqual(tabMoved(tabMoved(draft)), draft);
});
