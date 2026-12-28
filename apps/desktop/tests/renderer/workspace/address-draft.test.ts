// The address the person types stays while the tab moves, unless it is the address they sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answered,
  atAnotherTab,
  NEW_FIELD,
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

/** The field with `text` typed in it. */
const typing = (field: typeof NEW_FIELD, text: string) => ({
  ...field,
  draft: typed(field.draft, text),
});

void test("the answer to an address sent says whether it was one, and opens it", () => {
  const field = typing(NEW_FIELD, "orchard");
  const sent = { stay: field.stay, address: "orchard", moved: false };
  assert.deepEqual(answered(field, { ...sent, opens: false }), { ...field, refused: true });
  const opens = answered({ ...field, refused: true }, { ...sent, opens: true });
  assert.deepEqual(opens, { ...field, draft: { typed: "orchard", sent: "orchard" } });
});

// Next 1050, found by CodeRabbit on #550.
void test("an answer that comes once the person is at another tab changes nothing there", () => {
  const sent = { stay: NEW_FIELD.stay, address: SENT, moved: true };
  const other = atAnotherTab(typing(NEW_FIELD, SENT));
  assert.deepEqual([other.draft, other.refused], [NO_DRAFT, false], "it starts with none of it");
  const refused = { ...typing(other, "orchard"), refused: true };
  assert.equal(answered(refused, { ...sent, opens: true }), refused, "its red line stays");
  const same = typing(other, SENT);
  assert.equal(
    answered(same, { ...sent, opens: true }),
    same,
    "the same address typed there stays",
  );
  assert.equal(answered(same, { ...sent, opens: false }), same, "it was not refused there");
  const back = atAnotherTab(other);
  assert.equal(answered(back, { ...sent, opens: false }), back, "nor once they are back");
});
