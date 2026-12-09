// What joins the pictures of a message not sent yet, and what comes back into the box when the
// main process refuses the message (PROGRESS, Questions 68).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import { fitting, pictureOf, restoredText } from "../../../src/renderer/workspace/picture-draft.ts";

// Made-up data only (AGENTS.md, rule 8).
const file = (name: string, size = 64) => ({ name, size });
const held = (size: number) => ({ bytes: new Uint8Array(size) });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

void test("files that fit join the draft in the order given, and nothing is refused", () => {
  const files = [file("a.png"), file("b.jpg")];
  assert.deepEqual(fitting([], files), { taken: files });
});

void test("a file too large or named too long is left out and named, and the rest join", () => {
  const large = file("large.png", PICTURE_BYTES_MAX + 1);
  const most = file("most.png", PICTURE_BYTES_MAX);
  assert.deepEqual(fitting([], [file("a.png"), large, most]), {
    taken: [file("a.png"), most],
    refused: { reason: "size", picture: "large.png" },
  });
  const long = file("n".repeat(PICTURE_NAME_MAX + 1));
  assert.deepEqual(fitting([], [long, file("b.png")]), {
    taken: [file("b.png")],
    refused: { reason: "name" },
  });
  assert.deepEqual(fitting([], [file("n".repeat(PICTURE_NAME_MAX))]).refused, undefined);
});

void test("a draft stops at the count an application may hold", () => {
  const full = Array.from({ length: PICTURES_MAX - 1 }, () => held(8));
  assert.deepEqual(fitting(full, [file("a.png"), file("b.png")]), {
    taken: [file("a.png")],
    refused: { reason: "count" },
  });
});

void test("a draft stops at the size an application may hold, and a smaller file after still joins", () => {
  const half = PICTURES_BYTES_MAX / 2;
  const fits = file("fits.png", half);
  const over = file("over.png", 65);
  const small = file("small.png", 64);
  assert.deepEqual(fitting([held(half - 64)], [fits, over, small]), {
    taken: [fits, small],
    refused: { reason: "total" },
  });
});

void test("the first reason is the one told", () => {
  const large = file("large.png", PICTURE_BYTES_MAX + 1);
  const long = file("n".repeat(PICTURE_NAME_MAX + 1));
  assert.deepEqual(fitting([], [large, long]).refused, { reason: "size", picture: "large.png" });
});

void test("a file read is a picture by its bytes, whatever its name", () => {
  assert.deepEqual(pictureOf("form.jpg", PNG), { name: "form.jpg", kind: "png", bytes: PNG });
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  assert.deepEqual(pictureOf("cv.png", pdf), { reason: "kind", picture: "cv.png" });
  assert.deepEqual(pictureOf("empty.png", new Uint8Array(0)), {
    reason: "kind",
    picture: "empty.png",
  });
});

void test("the words of a message that was not kept come back after anything written since, as in T3 Code", () => {
  assert.equal(restoredText("", "The form asks this."), "The form asks this.");
  assert.equal(restoredText("  \n", "The form asks this."), "The form asks this.");
  assert.equal(
    restoredText("And one more", "The form asks this."),
    "And one more\n\nThe form asks this.",
  );
});
