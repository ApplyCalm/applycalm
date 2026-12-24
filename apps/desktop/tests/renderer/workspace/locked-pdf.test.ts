// A locked PDF in the draft of a message box, until its password gives its text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import { isLockedFile, unlock, unlockedInto } from "../../../src/renderer/workspace/locked-pdf.ts";
import type { DraftAttachment } from "../../../src/renderer/workspace/picture-draft.ts";

const pdf = (key: string, locked: boolean): DraftAttachment => ({
  key,
  name: "certificate.pdf",
  kind: "pdf",
  bytes: new Uint8Array(500),
  ...(locked ? { locked: true } : {}),
});
const box = (pictures: readonly DraftAttachment[]) => ({
  text: "Read this",
  pictures,
  fields: [],
  mentions: [],
  interrupted: [],
  refused: { reason: "longText" as const, picture: "certificate.pdf" },
  unsent: false,
});

void test("a PDF that opened takes its place as its text, with the name and size of the file", () => {
  const before = pdf("a", false);
  const after = pdf("c", true);
  const now = unlockedInto(box([before, pdf("b", true), after]), "b", "Example certificate");
  assert.deepEqual(now.pictures, [
    before,
    { key: "b", name: "certificate.pdf", kind: "txt", text: "Example certificate", size: 500 },
    after,
  ]);
  assert.deepEqual(now.pictures.map(isLockedFile), [false, false, true]);
  assert.equal(now.refused, undefined);
});

void test("a PDF the person removed while it opened stays out", () => {
  const held = [pdf("a", true)];
  assert.deepEqual(unlockedInto(box(held), "gone", "Example").pictures, held);
});

void test("an unlock the person closed before it began leaves the draft as it was", async () => {
  const fixture = new URL(
    "../../../../../packages/resume-engine/tests/fixtures/locked.pdf",
    import.meta.url,
  );
  const file = { ...pdf("a", true), bytes: new Uint8Array(readFileSync(fixture)) };
  assert.ok(isLockedFile(file));
  const held = box([file]);
  boxes.change("closed", () => held);
  assert.equal(
    await unlock({ file, draft: "closed" }, "orchard lane", AbortSignal.abort()),
    undefined,
  );
  assert.equal(boxes.get("closed"), held);
});
