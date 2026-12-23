import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrowTurn,
  isDocument,
  isSentPictures,
  turnedTo,
} from "../../../src/renderer/workspace/attachment-preview.ts";
import { attachmentDialog } from "../../../src/renderer/workspace/folder-files.ts";

const SENT = {
  sent: [
    { id: 4, name: "first.png" },
    { id: 5, name: "second.png" },
  ],
  at: 1,
};

void test("a preview goes on from the last picture to the first, and back", () => {
  assert.equal(turnedTo(0, 1, 3), 1);
  assert.equal(turnedTo(2, 1, 3), 0);
  assert.equal(turnedTo(0, -1, 3), 2);
});

void test("the arrow toward the end of a line shows the next picture in both directions", () => {
  assert.equal(arrowTurn("ArrowRight", false), 1);
  assert.equal(arrowTurn("ArrowLeft", false), -1);
  assert.equal(arrowTurn("ArrowRight", true), -1);
  assert.equal(arrowTurn("ArrowLeft", true), 1);
  assert.equal(arrowTurn("ArrowDown", false), undefined);
});

void test("a sent picture's preview waits for the dialog that is open", () => {
  assert.equal(attachmentDialog(undefined, SENT), SENT);
  const folder = { picked: [new File([], "A.pdf")] };
  assert.equal(attachmentDialog(folder, SENT), folder);
  assert.equal(isSentPictures(SENT), true);
  const draft = { key: "a", name: "A.pdf", kind: "pdf", bytes: new Uint8Array(1) } as const;
  assert.equal(isSentPictures(draft), false);
  assert.equal(isDocument(draft), true);
  assert.equal(isDocument(SENT), false);
});
