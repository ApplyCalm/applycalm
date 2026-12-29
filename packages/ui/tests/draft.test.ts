// The text of a field that has no button of its own to save it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Draft, follow, given, refused, settled, startOf, tried } from "../src/draft.ts";

void test("text typed while a save is under way stays, as the saved value comes in", () => {
  const sent = tried(given(startOf(""), "--rules"), undefined);
  const typing = given(sent, "--rules more");
  // The value comes back as it was sent, or empty as a locked one does.
  for (const value of ["--rules", "", "--rules as saved"])
    assert.equal(settled(follow(typing, value), "--rules").text, "--rules more");
});

void test("a saved text gives way to the value, also as the app wrote it", () => {
  const sent = tried(given(startOf("~/one"), "~/two"), undefined);
  assert.equal(follow(sent, "/home/two").text, undefined);
  assert.equal(settled(sent, "~/two").text, undefined);
});

void test("a text that was tried and not kept gives way to a value from elsewhere", () => {
  const wrong = tried(given(startOf("a"), 'a "'), "open quote");
  assert.deepEqual([wrong.text, wrong.fault], ['a "', "open quote"]);
  const reset = follow(wrong, "");
  assert.deepEqual([reset.text, reset.fault], [undefined, undefined]);
  assert.equal(follow(wrong, "a"), wrong);
  assert.equal(given(wrong, 'a "b"').fault, undefined);
});

/** `text` is typed into the field and goes to be saved. */
const sending = (draft: Draft, text: string) => tried(given(draft, text), undefined);

void test("what was typed last stays as an older save comes back", () => {
  const first = sending(startOf("saved"), "one");
  // The value comes back as it was sent or as the app wrote it, before the save ends or with it.
  for (const value of ["one", "one as saved", "saved"])
    for (const early of [true, false]) {
      const back = (draft: Draft) => {
        const seen = early ? follow(draft, value) : draft;
        return follow(settled(seen, "one"), value);
      };
      const wrong = back(tried(given(first, 'two "'), "open quote"));
      assert.deepEqual([wrong.text, wrong.fault], ['two "', "open quote"]);
      assert.equal(back(given(first, "tw")).text, "tw");
      const second = back(sending(first, "two"));
      assert.equal(second.text, "two");
      assert.equal(refused(second, "two").text, "two");
      assert.equal(follow(settled(second, "two"), "two").text, undefined);
      // Nothing is on its way any more, so a Reset takes the place of both.
      assert.equal(follow(wrong, "").text, undefined);
      assert.equal(follow(refused(second, "two"), "").text, undefined);
    }
});

void test("a text sent again after another one waits for its own save", () => {
  const again = sending(sending(sending(startOf(""), "one"), "two"), "one");
  const once = follow(settled(again, "one"), "one");
  assert.equal(follow(once, "two").text, "one");
  const twice = follow(settled(once, "two"), "two");
  assert.equal(twice.text, "one");
  assert.equal(follow(settled(twice, "one"), "one").text, undefined);
});

void test("a value from elsewhere leaves the texts on their way as they are", () => {
  const reset = follow(sending(startOf("saved"), "one"), "");
  assert.equal(reset.text, undefined);
  const next = settled(sending(reset, "two"), "one");
  assert.equal(follow(next, "one").text, "two");
  assert.equal(settled(follow(next, "one"), "two").text, undefined);
});

void test("what a save said of a text goes with that text", () => {
  const long = sending(startOf("saved"), "too long");
  const said = refused(long, "too long", "Use a shorter one.");
  assert.deepEqual([said.text, said.refusal], ["too long", "Use a shorter one."]);
  assert.equal(given(said, "short").refusal, undefined);
  assert.equal(tried(said, undefined).refusal, undefined);
  assert.equal(follow(said, "").refusal, undefined);
  // A late answer says nothing of the text that took the place of its own.
  assert.equal(refused(given(long, "short"), "too long", "Use a shorter one.").refusal, undefined);
  // An older save that ends well leaves it.
  const older = refused(sending(sending(startOf(""), "one"), "too long"), "too long", "Shorter.");
  assert.equal(follow(settled(older, "one"), "one").refusal, "Shorter.");
});
