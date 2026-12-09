// Files dropped on an application's row in the sidebar wait for that application's message box,
// as T3 Code's sidebarPendingFileDropStore.ts holds them for its composer.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  holdDropped,
  onDropped,
  takeDropped,
} from "../../../src/renderer/workspace/dropped-pictures.ts";

// Made-up data only (AGENTS.md, rule 8).
const file = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });
const names = (files: readonly File[] | undefined) => files?.map(({ name }) => name);

void test("the box of the application dropped on takes its files once, in the order dropped", () => {
  holdDropped("7", { files: [file("form.png")], folders: [] });
  holdDropped("8", { files: [file("other.png")], folders: [] });
  holdDropped("7", { files: [file("question.png")], folders: [file("photos")] });
  const taken = takeDropped("7");
  assert.deepEqual(names(taken?.files), ["form.png", "question.png"]);
  assert.deepEqual(names(taken?.folders), ["photos"]);
  assert.equal(takeDropped("7"), undefined);
  assert.deepEqual(names(takeDropped("8")?.files), ["other.png"]);
});

void test("a box already open hears of each drop on its row, until it stops listening", () => {
  let heard = 0;
  const stop = onDropped(() => {
    heard += 1;
  });
  holdDropped("9", { files: [file("form.png")], folders: [] });
  stop();
  holdDropped("9", { files: [file("again.png")], folders: [] });
  assert.equal(heard, 1);
  assert.deepEqual(names(takeDropped("9")?.files), ["form.png", "again.png"]);
});
