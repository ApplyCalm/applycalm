// What becomes of a file a phone sends for a new CV (ARCHITECTURE §8): it is turned away, or it is the
// one file of the import. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { zip } from "../../../../packages/resume-engine/src/zip.ts";
import { asks, BYTES, FILE, finds, LIMIT } from "./kept-import.ts";
import { fixture, phoneOf, phoneOn } from "./phone-import-setup.ts";

const text = (words: string) => new TextEncoder().encode(words);

void test(
  "a file no CV can be read from is turned away, and leaves no import open",
  LIMIT,
  async () => {
    const on = phoneOn();
    const bomb = zip([
      { name: "word/document.xml", data: Buffer.alloc(CV_FILE_BYTES_MAX + 1, " ") },
    ]);
    const cases = [
      ["notCv", text("Just some notes")],
      ["notCv", Uint8Array.of(0x50, 0x4b, 3, 4, 9)],
      ["unopened", text("%PDF-1.7 and no more")],
      ["pictures", fixture("blank.pdf")],
      ["tooBig", new Uint8Array(bomb)],
    ] as const;
    for (const [why, bytes] of cases) {
      assert.equal(await on.sends(bytes), why);
      assert.deepEqual((await on.now()).now, { kind: "none" }, why);
    }
    // Told from the first part, before the rest is sent.
    const first = { name: FILE, size: CV_FILE_BYTES_MAX + 1, from: 0, bytes: BYTES };
    assert.equal(await on.phones.give(first, on.rana), "tooBig");
    assert.deepEqual(on.kept.list(), []);
  },
);

void test(
  "a CV with more text than an agent gets in one message is taken whole",
  LIMIT,
  async () => {
    const on = phoneOn();
    const words = "Drew train routes. ".repeat(1500);
    const open =
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">';
    const body = `${open}<w:body><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:body></w:document>`;
    const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
    const long = zip([
      { name: "[Content_Types].xml", data: Buffer.from(types) },
      { name: "word/document.xml", data: Buffer.from(body) },
    ]);
    assert.equal(await on.sends(new Uint8Array(long), "rana.docx"), "here");
  },
);

void test(
  "a file no CV can be read from leaves the phone's file before it as it was",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    const before = await on.shownTo();
    assert.equal(await on.sends(fixture("blank.pdf"), "scan.pdf"), "pictures");
    assert.equal(await on.sends(text("%PDF-1.7 and no more"), "cut.pdf"), "unopened");
    assert.deepEqual(await on.shownTo(), before);
    assert.deepEqual(on.phones.told(5), { at: 5, file: FILE, kind: "file" });
    assert.equal(await on.sends(fixture("cv.docx"), "rana.docx"), "here");
    assert.deepEqual(
      on.kept.list().map(({ name }) => name),
      ["rana.docx"],
    );
    assert.equal(await on.phones.read(before, on.rana), "changedSince");
    assert.equal(await on.reads(), "done");
  },
);

void test(
  "a file no CV can be read from leaves why the last run brought nothing",
  LIMIT,
  async () => {
    const resetsAt = "2026-12-28T18:00:00.000Z";
    const over = new CodexTurnFailed({ message: "", limit: { resetsAt } });
    let harness = () => fakeHarness([], { fails: over });
    const on = phoneOn(() => harness());
    await on.sends();
    await on.reads();
    const ended = { why: "usageLimit", resetsAt };
    assert.deepEqual((await on.broughtNothing()).ended, ended);
    const sending = on.sends(fixture("blank.pdf"), "scan.pdf");
    // None of it is about the file on its way.
    const { now } = await on.now();
    assert.ok(now.kind === "file");
    assert.deepEqual([now.file.name, now.opening, now.ended], ["scan.pdf", true, undefined]);
    assert.equal(await sending, "pictures");
    assert.deepEqual((await on.broughtNothing()).ended, ended);
    // A question about the AI provider waits at the computer as before, and can be answered there.
    harness = asks;
    await on.reads();
    assert.deepEqual((await on.broughtNothing()).ended, { why: "provider" });
    assert.equal(await on.sends(fixture("blank.pdf"), "scan.pdf"), "pictures");
    harness = finds;
    assert.equal((await on.kept.confirmProvider()).kind, "found");
  },
);

void test("another file leaves nothing of the last run", LIMIT, async () => {
  const on = phoneOn(() => fakeHarness([], { ended: "failed" }));
  await on.sends();
  await on.reads();
  assert.deepEqual((await on.broughtNothing()).ended, { why: "stopped" });
  assert.equal(await on.sends(fixture("cv.docx"), "rana.docx"), "here");
  assert.equal((await on.broughtNothing()).ended, undefined);
});

void test("Remove reaches no file that is still being opened", LIMIT, async () => {
  const on = phoneOn();
  await on.sends();
  const { import: before } = await on.shownTo();
  const other = on.sends(fixture("cv.docx"), "rana.docx");
  assert.equal(await on.phones.drop({ import: before }, on.rana), "changedSince");
  assert.equal(await other, "here");
  assert.deepEqual(
    on.kept.list().map(({ name }) => name),
    ["rana.docx"],
  );
});

void test(
  "a file is turned away once the import became something else while it was opened",
  LIMIT,
  async () => {
    const on = phoneOn();
    const names = () => on.kept.list().map(({ name, phone }) => [name, phone === true]);
    // Someone removed it at the computer.
    const removed = on.sends();
    on.kept.startOver("files");
    assert.equal(await removed, "busy");
    assert.deepEqual([names(), (await on.now()).now], [[], { kind: "none" }]);
    // Someone added one of the same name there.
    const [beside] = await Promise.all([on.sends(), on.add(FILE)]);
    assert.deepEqual([beside, names()], ["busy", [[FILE, false]]]);
    on.kept.startOver("files");
    // Someone there has the AI read the file it was to replace.
    await on.sends();
    const other = on.sends(fixture("cv.docx"), "rana.docx");
    const found = on.kept.find();
    assert.equal(await other, "busy");
    assert.equal((await found).kind, "found");
    assert.deepEqual(names(), [[FILE, true]]);
  },
);

void test("two phones that send a file at once leave one file in the import", LIMIT, async () => {
  const on = phoneOn();
  const answers = await Promise.all([
    on.sends(),
    on.sends(fixture("cv.docx"), "rana.docx", phoneOf(2)),
  ]);
  assert.deepEqual(answers, ["here", "busy"]);
  assert.deepEqual(
    on.kept.list().map(({ name }) => name),
    [FILE],
  );
});
