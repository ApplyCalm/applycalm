import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closed,
  deleted,
  drafted,
  finished,
  NO_COMMENTS,
  toSend,
} from "../../../src/renderer/workspace/cv-comments.ts";

void test("a finished comment is sent with its words trimmed, in the order of the card's changes", () => {
  const first = finished(drafted(NO_COMMENTS, 2, " Shorter \n"), 2);
  const both = finished(drafted(first, 0, "Name the city"), 0);
  assert.equal(both.drafts.size, 0);
  assert.deepEqual(toSend(both, [0, 1, 2]), [
    { index: 0, text: "Name the city" },
    { index: 2, text: "Shorter" },
  ]);
});

void test("words left in an open box are sent, and a blank box sends the comment it opened on", () => {
  const kept = finished(drafted(NO_COMMENTS, 0, "Shorter"), 0);
  assert.deepEqual(toSend(drafted(kept, 0, "Longer"), [0]), [{ index: 0, text: "Longer" }]);
  assert.deepEqual(toSend(drafted(kept, 0, "  "), [0]), [{ index: 0, text: "Shorter" }]);
  assert.deepEqual(toSend(drafted(NO_COMMENTS, 0, "  "), [0]), []);
});

void test("closing a box leaves its comment, and a blank one finished deletes it", () => {
  const kept = finished(drafted(NO_COMMENTS, 0, "Shorter"), 0);
  assert.deepEqual(closed(drafted(kept, 0, "Longer"), 0), kept);
  assert.equal(finished(drafted(kept, 0, " "), 0).finished.size, 0);
  assert.equal(deleted(kept, 0).finished.size, 0);
});

void test("a comment on a change the card no longer offers is not sent", () => {
  const kept = finished(drafted(NO_COMMENTS, 3, "Shorter"), 3);
  assert.deepEqual(toSend(kept, [0, 1]), []);
});
