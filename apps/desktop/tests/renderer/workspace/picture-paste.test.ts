// What a paste into the message box attaches, by T3 Code's rule (`composerAttachmentFiles.ts`),
// kept to its parts for pictures.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  besidePastedText,
  pasteAttaches,
  pasteDoes,
  pasteNotReady,
  transferred,
} from "../../../src/renderer/workspace/picture-paste.ts";

// Made-up data only (AGENTS.md, rule 8).
const png = (name = "image.png", size = 64) => ({ name, type: "image/png", size });
const pdf = { name: "cv.pdf", type: "application/pdf", size: 64 };

void test("a picture pasted with no text attaches", () => {
  assert.ok(pasteAttaches({ files: [png()], plainText: "", htmlIsOnlyImage: false }));
});

void test("a file that is no picture, pasted with no text, is taken too, so the box can say why not", () => {
  assert.ok(pasteAttaches({ files: [pdf], plainText: "", htmlIsOnlyImage: false }));
});

void test("text pasted with no file pastes as text", () => {
  assert.ok(!pasteAttaches({ files: [], plainText: "Lead with the maps", htmlIsOnlyImage: false }));
  assert.ok(!pasteAttaches({ files: [], plainText: "", htmlIsOnlyImage: false }));
});

void test("a browser's Copy Image, whose text is the picture's address, attaches the picture", () => {
  const plainText = "https://kestrelmaps.example/form.png";
  assert.ok(pasteAttaches({ files: [png()], plainText, htmlIsOnlyImage: true }));
});

void test("files copied in the file manager, whose text is their names, attach", () => {
  const files = [png("question.png"), png("form.png")];
  const plainText = "question.png\r\nform.png\n";
  assert.ok(pasteAttaches({ files, plainText, htmlIsOnlyImage: false }));
});

void test("text from a word processor, which adds a picture of the text, pastes as text", () => {
  const plainText = "Built the map renderer couriers use in 12 cities";
  assert.ok(!pasteAttaches({ files: [png()], plainText, htmlIsOnlyImage: false }));
  assert.deepEqual(besidePastedText({ files: [png()], plainText, htmlHasImageAndText: false }), []);
});

void test("a chat message copied with its picture pastes its text and attaches its picture", () => {
  const files = [png(), pdf];
  const plainText = "The form asks this";
  assert.ok(!pasteAttaches({ files, plainText, htmlIsOnlyImage: false }));
  assert.deepEqual(besidePastedText({ files, plainText, htmlHasImageAndText: true }), [png()]);
  assert.deepEqual(besidePastedText({ files, plainText: "", htmlHasImageAndText: true }), []);
});

void test("a picture still on its way from another device is not ready: an item with no file, or an empty file", () => {
  assert.ok(pasteNotReady({ types: ["Files"], files: [], folders: [], unready: 1 }));
  assert.ok(
    pasteNotReady({ types: ["Files"], files: [png("photo.png", 0)], folders: [], unready: 0 }),
  );
  assert.ok(!pasteNotReady({ types: ["Files"], files: [png()], folders: [], unready: 0 }));
  assert.ok(!pasteNotReady({ types: ["Files"], files: [], folders: [], unready: 0 }));
  // Text beside the picture pastes as usual.
  assert.ok(!pasteNotReady({ types: ["Files", "text/plain"], files: [], folders: [], unready: 1 }));
  assert.ok(
    !pasteNotReady({ types: ["Files"], files: [{ ...pdf, size: 0 }], folders: [], unready: 0 }),
  );
});

const entry = (isDirectory: boolean) => ({ isDirectory });

const item = (file: object | null, type: string, folder = false) => ({
  kind: "file",
  type,
  getAsFile: () => file,
  webkitGetAsEntry: () => (file === null ? null : entry(folder)),
});

void test("what a paste or a drop carries is split into its files, its folders and the pictures not ready yet", () => {
  const question = png("question.png");
  const folder = { name: "Screenshots", type: "", size: 0 };
  const items = [
    item(question, "image/png"),
    item(folder, "", true),
    item(null, "image/jpeg"),
    item(null, "application/pdf"),
    { kind: "string", type: "text/plain", getAsFile: () => null, webkitGetAsEntry: () => null },
  ];
  assert.deepEqual(transferred({ items }), { files: [question], folders: [folder], unready: 1 });
});

void test("a folder pasted alone is not a picture still on its way", () => {
  const folder = { name: "Applications", type: "", size: 0 };
  assert.ok(!pasteNotReady({ types: ["Files"], files: [], folders: [folder], unready: 1 }));
});

const paste = (over: Partial<Parameters<typeof pasteDoes>[0]>) =>
  pasteDoes({
    types: ["Files"],
    files: [],
    folders: [],
    unready: 0,
    plainText: "",
    html: () => "none",
    ...over,
  });

void test("a paste of a picture still on its way waits, and pastes nothing", () => {
  assert.deepEqual(paste({ unready: 1 }), { does: "wait" });
});

void test("a pasted picture attaches in place of the text, and so does a pasted folder", () => {
  const files = [png()];
  assert.deepEqual(paste({ files }), { does: "attach", files });
  const folder = { name: "Applications", type: "", size: 0 };
  assert.deepEqual(paste({ folders: [folder] }), { does: "attach", files: [] });
});

const unread = () => assert.fail("The HTML of a paste with no file was read");

void test("a Copy Image attaches by what its HTML holds, which is read only for files with text", () => {
  const files = [png()];
  const plainText = "https://kestrelmaps.example/form.png";
  const types = ["Files", "text/plain", "text/html"];
  assert.deepEqual(paste({ types, files, plainText, html: () => "only-image" }), {
    does: "attach",
    files,
  });
  assert.deepEqual(paste({ types: ["text/plain"], plainText, html: unread }), {
    does: "paste",
    beside: [],
  });
});

void test("a message copied with its picture pastes its text, and the picture attaches beside it", () => {
  const files = [png(), pdf];
  const types = ["Files", "text/plain", "text/html"];
  const plainText = "Here is the form";
  assert.deepEqual(paste({ types, files, plainText, html: () => "image-and-text" }), {
    does: "paste",
    beside: [png()],
  });
  assert.deepEqual(paste({ types, files, plainText, html: () => "none" }), {
    does: "paste",
    beside: [],
  });
});
