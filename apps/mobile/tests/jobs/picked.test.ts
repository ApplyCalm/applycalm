// What the phone takes of a picked file: never more than a CV may have, what was read whatever
// happens to the copy, and a name the computer takes. Made-up names only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { CV_FILE_BYTES_MAX, FILE_NAME_MAX } from "@applycalm/core/phone-link/cvs";
import { clearPicked, fileNameOf, readPicked } from "../../src/jobs/picked.ts";

/** A file of `bytes`, which gives at most `atOnce` of them for each read. */
function onPhone(bytes: Uint8Array, atOnce = Infinity) {
  const seen = { read: 0, closed: 0, dropped: 0 };
  const file = {
    size: bytes.length as number | undefined,
    open: () => ({
      readBytes: async (length: number) => {
        const part = bytes.subarray(seen.read, seen.read + Math.min(length, atOnce));
        seen.read += part.length;
        return part;
      },
      close: () => {
        seen.closed += 1;
      },
    }),
    drop: () => {
      seen.dropped += 1;
    },
  };
  return { file, seen };
}
const BYTES = Uint8Array.from({ length: 1000 }, (_, at) => at % 251);
const TIDY = { closed: 1, dropped: 1 };
const cloudIsAway = () => Promise.reject(new Error("The cloud is away"));
const noCopy = () => assert.fail("No copy is made");
const breaks = () => {
  throw new Error("Rana.pdf can't be removed");
};

void test("startup removes only abandoned picked copies and keeps going after a failure", () => {
  const cache = mkdtempSync(join(tmpdir(), "applycalm-picked-"));
  const said = mock.method(console, "error", () => undefined);
  try {
    for (const name of ["picked-first", "picked-second", "original.pdf", "unpicked-file"])
      writeFileSync(join(cache, name), BYTES);
    const files = readdirSync(cache).map((name) => ({
      name,
      delete: () => unlinkSync(join(cache, name)),
    }));
    clearPicked(() => [{ name: "picked-busy", delete: breaks }, ...files]);
    assert.deepEqual(readdirSync(cache).toSorted(), ["original.pdf", "unpicked-file"]);
    clearPicked(breaks);
    assert.deepEqual(
      said.mock.calls.map(({ arguments: words }) => words),
      [["The copy of a picked file was not deleted."], ["The cache could not be read."]],
    );
  } finally {
    said.mock.restore();
    rmSync(cache, { recursive: true });
  }
});

void test("a file is read whole, however little each read gives, and its copy goes", async () => {
  const { file, seen } = onPhone(BYTES, 300);
  assert.deepEqual(await readPicked(file), BYTES);
  assert.deepEqual(seen, { read: 1000, ...TIDY });
});

void test("no more of a file is read than tells that it is too large, whatever its size says", async () => {
  for (const size of [undefined, 5]) {
    const { file, seen } = onPhone(new Uint8Array(CV_FILE_BYTES_MAX * 2), 4_000_000);
    assert.equal(await readPicked({ ...file, size }), "tooBig");
    assert.deepEqual(seen, { read: CV_FILE_BYTES_MAX + 1, ...TIDY });
  }
  const { file, seen } = onPhone(new Uint8Array(CV_FILE_BYTES_MAX + 1));
  assert.equal(await readPicked(file), "tooBig");
  assert.deepEqual(seen, { read: 0, closed: 0, dropped: 1 });
  const most = await readPicked(onPhone(new Uint8Array(CV_FILE_BYTES_MAX)).file);
  assert.equal(most.length, CV_FILE_BYTES_MAX);
});

void test("a copy that can't be deleted takes nothing from what was read, and is reported", async () => {
  const said = mock.method(console, "error", () => undefined);
  try {
    const { file } = onPhone(BYTES);
    assert.deepEqual(await readPicked({ ...file, drop: breaks }), BYTES);
    assert.equal(
      await readPicked({ ...file, size: CV_FILE_BYTES_MAX + 1, drop: breaks }),
      "tooBig",
    );
    const open = () => ({ ...onPhone(BYTES).file.open(), close: breaks });
    assert.deepEqual(await readPicked({ ...file, open }), BYTES);
    // The log of the phone gets no name of a file.
    const lines = said.mock.calls.map(({ arguments: words }) => words.join(" "));
    const copy = "The copy of a picked file was not deleted.";
    assert.deepEqual(lines, [copy, copy, "A picked file was not closed."]);
  } finally {
    said.mock.restore();
  }
});

void test("a file the phone can't read is told as such, closed and deleted", async () => {
  const { file, seen } = onPhone(BYTES);
  const broken = { ...file.open(), readBytes: () => Promise.reject(new Error("Gone")) };
  assert.equal(await readPicked({ ...file, open: () => broken }), "unread");
  assert.deepEqual(seen, { read: 0, ...TIDY });
  assert.equal(await readPicked({ ...file, open: breaks }), "unread");
  // It says that it has something, and gives nothing.
  assert.equal(await readPicked({ ...onPhone(new Uint8Array()).file, size: 9 }), "unread");
  assert.deepEqual(await readPicked(onPhone(new Uint8Array()).file), new Uint8Array());
});

void test("a file that another app hands over is copied first, and the copy always goes", async () => {
  const { file, seen } = onPhone(BYTES);
  const copied = Promise.withResolvers<void>();
  const open = mock.fn(file.open);
  const reading = readPicked({ ...file, open, copy: () => copied.promise });
  await Promise.resolve();
  // It can take a while to come from a cloud, and nothing is there to open before.
  assert.deepEqual(seen, { read: 0, closed: 0, dropped: 0 });
  assert.equal(open.mock.callCount(), 0);
  copied.resolve();
  assert.deepEqual(await reading, BYTES);
  assert.equal(open.mock.callCount(), 1);
  assert.deepEqual(seen, { read: 1000, ...TIDY });
  const failed = onPhone(BYTES);
  assert.equal(await readPicked({ ...failed.file, copy: cloudIsAway }), "unread");
  assert.deepEqual(failed.seen, { read: 0, closed: 0, dropped: 1 });
  // One that says it is too large is not fetched at all.
  assert.equal(await readPicked({ ...file, size: CV_FILE_BYTES_MAX + 1, copy: noCopy }), "tooBig");
});

void test("a name is as the person gave it while the computer takes it", () => {
  assert.equal(fileNameOf("سيرة رنا.pdf", "My CV"), "سيرة رنا.pdf");
  const longest = `${"a".repeat(FILE_NAME_MAX - 4)}.pdf`;
  assert.equal(fileNameOf(longest, "My CV"), longest);
  for (const none of ["", "  "]) assert.equal(fileNameOf(none, "My CV"), "My CV");
});

void test("a longer name keeps its ending, and no letter of it is cut in two", () => {
  assert.equal(fileNameOf(`${"a".repeat(300)}.docx`, "My CV"), `${"a".repeat(250)}.docx`);
  assert.equal(fileNameOf("a".repeat(300), "My CV"), "a".repeat(FILE_NAME_MAX));
  // Its first letter alone is longer than a name may be.
  assert.equal(fileNameOf(`e${"\u0301".repeat(300)}.pdf`, "My CV"), "My CV");
  // Each takes more than one place, and one of them would lie across the limit.
  for (const letter of ["😀", "e\u0301", "ب\u0651\u064E", "👩\u200d💻"]) {
    const name = fileNameOf(`a${letter.repeat(200)}.pdf`, "My CV");
    const kept = name.slice(1, -4);
    assert.ok(name.endsWith(".pdf") && name.length <= FILE_NAME_MAX, letter);
    assert.equal(kept, letter.repeat(kept.length / letter.length), letter);
    assert.ok(name.length > FILE_NAME_MAX - letter.length * 2);
  }
});
