// What a tile of the feed draws while its picture is asked of the main process.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownFor, showsOf } from "../../../src/renderer/workspace/feed-picture.ts";

// Made-up data only (AGENTS.md, rule 8).
const ADDRESS = "data:image/png;base64,iVBORw0KGgo=";

void test("a tile draws nothing while what it was given is another picture's", () => {
  const given = { id: 1, shows: showsOf(ADDRESS) };
  assert.deepEqual(shownFor(given, 1), { address: ADDRESS });
  assert.equal(shownFor(given, 2), undefined);
  assert.equal(shownFor(undefined, 1), undefined);
});

void test("a picture whose file is gone and one that could not be read each say so", () => {
  assert.equal(showsOf(null), "gone");
  assert.equal(shownFor({ id: 2, shows: "unread" }, 2), "unread");
});
