import assert from "node:assert/strict";
import { test } from "node:test";
import {
  folderChoices,
  attachmentDialog,
  listFolder,
} from "../../../src/renderer/workspace/folder-files.ts";

void test("a second source can open only after the current folder closes", () => {
  const first = { picked: [new File([], "A.pdf")] };
  const next = { picked: [new File([], "B.pdf")] };
  const open = attachmentDialog(undefined, first);
  assert.equal(open, first);
  assert.equal(attachmentDialog(open, next), first);
  const closed = attachmentDialog(open, undefined);
  assert.equal(closed, undefined);
  assert.equal(attachmentDialog(closed, next), next);
});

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

void test("a cancelled listing stops before sorting the chosen files", async () => {
  const source = { picked: [new File([], "Draft.pdf")] };
  await assert.rejects(listFolder(source, AbortSignal.abort()), { name: "AbortError" });
});

void test("the selected folder lists supported files without opening their contents", async () => {
  let opened = 0;
  const read = () => {
    opened += 1;
    throw new Error("The contents were read");
  };
  const unread = (name: string) =>
    Object.assign(new File(["Sample"], name), {
      arrayBuffer: read,
      bytes: read,
      slice: read,
      stream: read,
      text: read,
    });
  const file = unread("Draft.pdf");
  const source = { picked: [file, unread("notes.txt")] };
  const listing = await listFolder(source, new AbortController().signal);
  assert.equal(opened, 0);
  assert.equal(listing.incomplete, false);
  assert.equal(listing.files.length, 1);
  assert.equal(listing.files[0]?.file, file);
});
