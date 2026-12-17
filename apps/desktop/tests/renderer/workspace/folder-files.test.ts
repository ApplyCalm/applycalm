import assert from "node:assert/strict";
import { test } from "node:test";
import { folderChoices } from "../../../src/renderer/workspace/folder-files.ts";

void test("the folder lists supported names in order and keeps duplicate basenames distinct", () => {
  const first = new File([], "draft.pdf");
  const second = new File([], "draft.pdf");
  const choices = folderChoices([
    { path: "samples/b/draft.pdf", file: second },
    { path: "samples/a/draft.pdf", file: first },
    { path: "samples/fake.png.txt", file: new File([], "fake.png.txt") },
    { path: "samples/no-extension", file: new File([], "no-extension") },
  ]);
  assert.deepEqual(
    choices.map((choice) => choice.path),
    ["samples/a/draft.pdf", "samples/b/draft.pdf"],
  );
  assert.equal(choices[0]?.file, first);
  assert.equal(choices[1]?.file, second);
});

void test("folder selection accepts each supported extension regardless of case", () => {
  const kinds = ["JPEG", "jpg", "PnG", "WEBP", "gif", "heic", "HEIF", "pdf", "DocX"];
  const items = kinds.map((kind) => {
    const file = new File([], "sample." + kind);
    return { file, path: "folder/" + file.name };
  });
  assert.equal(folderChoices(items).length, kinds.length);
  assert.deepEqual(folderChoices([]), []);
});
