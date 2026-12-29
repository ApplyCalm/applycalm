// The address the person types stays while the tab moves, unless it is the address they sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answered,
  atAnotherTab,
  isAnotherTab,
  NEW_FIELD,
  NO_DRAFT,
  opened,
  typed,
  tabMoved,
  whileAt,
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
  const sent = { address: "orchard", moved: false };
  assert.deepEqual(answered(field, { ...sent, opens: false }), { ...field, refused: true });
  const opens = answered({ ...field, refused: true }, { ...sent, opens: true });
  assert.deepEqual(opens, { ...field, draft: { typed: "orchard", sent: "orchard" } });
});

void test("an answer to an address sent before says nothing of what is typed since", () => {
  const field = typing(NEW_FIELD, "orchard.example");
  const sent = { address: "orchard", moved: false };
  assert.equal(answered(field, { ...sent, opens: false }).refused, false);
  // The text of now was sent too, and refused before the answer to the first one came.
  assert.equal(answered({ ...field, refused: true }, { ...sent, opens: true }).refused, true);
});

/** The tabs `ids` with the one at `shown` on show. */
const tabsOf = (ids: readonly number[], shown = 0) => ({
  tabs: ids.map((id) => ({ id, title: "", address: "", visit: 0 })),
  shown,
});

void test("another tab on show, or none any more, is another stay, and the first tab to come is not", () => {
  assert.equal(isAnotherTab(1, tabsOf([1, 2])), false);
  assert.equal(isAnotherTab(1, tabsOf([1, 2], 1)), true);
  // A change of the browser profile takes the tabs away before it brings others.
  assert.equal(isAnotherTab(1, undefined), true);
  assert.equal(isAnotherTab(undefined, undefined), false);
  assert.equal(isAnotherTab(undefined, tabsOf([3])), false, "what they type opens it");
  assert.equal(isAnotherTab(undefined, tabsOf([3, 4], 1)), true, "the plus brought both");
});

void test("the next stay starts with nothing typed or refused", () => {
  const next = atAnotherTab({ ...typing(NEW_FIELD, SENT), refused: true });
  assert.deepEqual(next, { ...NEW_FIELD, stay: NEW_FIELD.stay + 1 });
});

// Next 1050, found by CodeRabbit on #550, and the council on the repair of it.
void test("an answer or a failure is heard only while the person is at the tab it was sent from", async () => {
  const heard: string[] = [];
  const hears = {
    answered: (opens: boolean) => heard.push(`${opens}`),
    failed: () => heard.push("failed"),
    came: () => (came += 1),
  };
  let came = 0;
  let stay = 1;
  const now = () => stay;
  await whileAt(now, Promise.resolve(true), hears);
  await whileAt(now, Promise.reject(new Error("The window is gone")), hears);
  assert.deepEqual(heard, ["true", "failed"]);
  const late = [Promise.withResolvers<boolean>(), Promise.withResolvers<boolean>()] as const;
  const waits = late.map(({ promise }) => whileAt(now, promise, hears));
  stay = 2;
  late[0].resolve(false);
  late[1].reject(new Error("The window is gone"));
  await Promise.all(waits);
  assert.equal(heard.length, 2, "nothing of them reaches the tab they went to");
  assert.equal(
    came,
    2,
    "each answer ends the trouble of the pane, a late one too, and no failure does",
  );
});
