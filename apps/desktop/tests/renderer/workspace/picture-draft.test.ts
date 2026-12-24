// What joins the pictures of a message not sent yet, and what comes back into the box when the
// main process refuses the message (PROGRESS, Questions 68).
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  openAsBlob,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import {
  fitting,
  joinEach,
  pastRoom,
  pictureOf,
  putBackInto,
  restoredText,
  told,
} from "../../../src/renderer/workspace/picture-draft.ts";

// Made-up data only (AGENTS.md, rule 8).
const file = (name: string, size = 64) => ({ name, size });
const held = (size: number) => ({ bytes: new Uint8Array(size) });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const picture = (name: string, size = 64) => ({
  name,
  kind: "png" as const,
  bytes: new Uint8Array(size),
});
type Picture = ReturnType<typeof picture>;

void test("a missing file reserves one place but no bytes", () => {
  const missing = { key: "missing", name: "lost.pdf" };
  const full = Array.from({ length: PICTURES_MAX - 1 }, () => held(1));
  assert.deepEqual(fitting([...full, missing], [file("extra.png")]), {
    taken: [],
    refused: { reason: "count" },
  });
  const last = file("last.png", PICTURE_BYTES_MAX);
  assert.deepEqual(fitting([missing, held(PICTURE_BYTES_MAX)], [last]), { taken: [last] });
});

/** A draft the files of a test join, and a read that takes a ".pdf" for no picture. */
function draftOf(start: readonly Picture[] = []) {
  const joined = [...start];
  return {
    joined,
    draft: { held: () => joined, join: (one: Picture) => void joined.push(one) },
    read: (one: { name: string; size: number }) =>
      Promise.resolve(
        one.name.endsWith(".pdf")
          ? { reason: "kind" as const, picture: one.name }
          : picture(one.name, one.size),
      ),
  };
}

const source = (name: string, type: string, size = PICTURE_BYTES_MAX + 1) => ({
  name,
  size,
  type,
});

void test("photo sources may shrink, but the converted files must fit both limits", async () => {
  const { joined, draft } = draftOf([
    picture("first.png", PICTURE_BYTES_MAX),
    picture("next.jpg", PICTURE_BYTES_MAX - 100),
  ]);
  const inputs = [
    source("camera.HEIF", "application/octet-stream"),
    source("scan.png", "image/png"),
    source("clipped.jpg", "image/jpeg"),
  ];
  const read = (one: { name: string }) =>
    Promise.resolve(picture(one.name, one.name === "scan.png" ? 90 : 50));
  assert.deepEqual(await joinEach(inputs, draft, read), { reason: "total" });
  assert.deepEqual(
    joined.slice(2).map((image) => image.name),
    ["camera.HEIF", "clipped.jpg"],
  );
  const big = source("photo.heic", "image/heic");
  const other = draftOf();
  assert.deepEqual(await joinEach([big], other.draft, other.read), {
    reason: "size",
    picture: big.name,
  });
  assert.deepEqual(other.joined, []);
  const tooLarge = source("huge.jpg", "image/jpeg", 50 * 1024 * 1024 + 1);
  for (const input of [tooLarge, source("text.pdf", "application/pdf")]) {
    assert.deepEqual(
      await joinEach([input], other.draft, () => assert.fail("read an oversized file")),
      { reason: "size", picture: input.name },
    );
  }
});

void test("an oversized file that moved keeps its size warning and the next file joins", async () => {
  const root = join(import.meta.dirname, "../../../dist");
  mkdirSync(root, { recursive: true });
  const folder = mkdtempSync(join(root, "moved-photo-"));
  try {
    const path = join(folder, "unknown");
    writeFileSync(path, PNG);
    truncateSync(path, PICTURE_BYTES_MAX + 1);
    const moved = Object.assign(await openAsBlob(path), { name: "unknown" });
    rmSync(path);
    const { draft, joined, read } = draftOf();
    const why = await joinEach([moved, file("later.png")], draft, read);
    assert.deepEqual(why, { reason: "size", picture: "unknown", readFailed: true });
    const full = draftOf(Array.from({ length: PICTURES_MAX }, () => picture("kept.png")));
    assert.deepEqual(await joinEach([moved], full.draft, full.read), { reason: "count" });
    assert.equal(full.joined.length, PICTURES_MAX);
    assert.deepEqual(
      joined.map((item) => item.name),
      ["later.png"],
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("an unnamed type with a large HEIC header gets a chance to shrink", async () => {
  const bytes = readFileSync(join(import.meta.dirname, "../../fixtures/blocks.heic"));
  const input = new File([bytes, new Uint8Array(PICTURE_BYTES_MAX)], "photo");
  const { joined, draft } = draftOf();
  const why = await joinEach([input], draft, () => Promise.resolve(picture("photo.jpg")));
  assert.equal(why, undefined);
  assert.deepEqual(
    joined.map((item) => item.name),
    ["photo.jpg"],
  );
});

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

void test("a file that is no picture takes no picture's place in the draft, and it is the one named", async () => {
  const pngs = Array.from({ length: PICTURES_MAX }, (_, at) => file(`${at}.png`));
  const { joined, draft, read } = draftOf();
  assert.deepEqual(await joinEach([file("cv.pdf"), ...pngs], draft, read), {
    reason: "kind",
    picture: "cv.pdf",
  });
  assert.deepEqual(
    joined.map(({ name }) => name),
    pngs.map(({ name }) => name),
  );
  // A file too large is refused unread, and the first reason is the one told.
  const large = file("large.png", PICTURE_BYTES_MAX + 1);
  const next = draftOf();
  const reads: string[] = [];
  const counted = (one: { name: string; size: number }) => {
    reads.push(one.name);
    return next.read(one);
  };
  assert.deepEqual(await joinEach([large, file("cv.pdf"), file("a.png")], next.draft, counted), {
    reason: "size",
    picture: "large.png",
  });
  assert.deepEqual(reads, ["cv.pdf", "a.png"]);
  assert.deepEqual(
    next.joined.map(({ name }) => name),
    ["a.png"],
  );
});

void test("a cancelled read skips the picture and cleanup follows each read, including a failure", async () => {
  const { joined, draft, read } = draftOf();
  const after: number[] = [];
  const active = { ...draft, finished: () => after.push(joined.length) };
  const files = [file("removed.png"), file("kept.png")];
  const why = await joinEach(files, active, (input) =>
    input.name === "removed.png" ? Promise.resolve(undefined) : read(input),
  );
  assert.equal(why, undefined);
  assert.deepEqual(
    joined.map(({ name }) => name),
    ["kept.png"],
  );
  await assert.rejects(
    joinEach([file("lost.png")], active, () => Promise.reject(new Error("lost file"))),
    /lost file/,
  );
  assert.deepEqual(after, [0, 1, 1]);
});

void test("a picture joins what the draft holds once it is read, not what it held before", async () => {
  const { joined, draft, read } = draftOf(
    Array.from({ length: PICTURES_MAX - 1 }, () => picture("held.png")),
  );
  // Another picture joins while this one is read, and the draft is full by then.
  const slow = (one: { name: string; size: number }) => {
    joined.push(picture("other.png"));
    return read(one);
  };
  assert.deepEqual(await joinEach([file("late.png")], draft, slow), { reason: "count" });
  assert.equal(joined.length, PICTURES_MAX);
});

void test("a missing or unreadable file leaves room for later files in the same drop", async () => {
  for (const reason of ["NotFoundError", "NotReadableError", "SecurityError"]) {
    const { joined, draft, read } = draftOf();
    const missing = (one: { name: string; size: number }) =>
      one.name === "moved.png"
        ? Promise.reject(new DOMException("Cannot open", reason))
        : read(one);
    const files = [file("a.png"), file("moved.png"), file("b.png")];
    assert.deepEqual(await joinEach(files, draft, missing), {
      reason: "readFailed",
      picture: "moved.png",
    });
    assert.deepEqual(
      joined.map(({ name }) => name),
      ["a.png", "b.png"],
    );
  }
});

void test("a file whose read fails keeps the pictures read before it in the draft, and the failure rises", async () => {
  const { joined, draft, read } = draftOf();
  const failing = (one: { name: string; size: number }) =>
    one.name === "moved.png" ? Promise.reject(new Error("The file moved")) : read(one);
  await assert.rejects(
    joinEach([file("a.png"), file("moved.png"), file("b.png")], draft, failing),
    /The file moved/,
  );
  assert.deepEqual(
    joined.map(({ name }) => name),
    ["a.png"],
  );
});

const EMPTY = {
  text: "",
  pictures: [],
  fields: [],
  mentions: [],
  interrupted: [],
  refused: undefined,
  unsent: false,
};
const attached = (name: string) => ({ ...picture(name), key: name, address: "" });

void test("the pictures of a message that was not kept come back first, and every one attached since stays", () => {
  const back = Array.from({ length: PICTURES_MAX }, (_, at) => attached(`back-${at}.png`));
  const pasted = attached("pasted-text.txt");
  const now = { ...EMPTY, pictures: [pasted], folded: pasted.name };
  const why = { reason: "unreadable", picture: "back-3.png" } as const;
  const box = putBackInto(now, back, why);
  assert.deepEqual(box.pictures, [...back, pasted]);
  assert.deepEqual(box.refused, why);
  // The line that names the pasted file stays true.
  assert.equal(box.folded, pasted.name);
  assert.equal(pastRoom(box.pictures), true);
  assert.equal(pastRoom(back), false);
});

void test("files past the size an application may hold are past its room", () => {
  const half = PICTURES_BYTES_MAX / 2;
  const heavy = [picture("one.png", half), picture("two.png", half)];
  assert.equal(pastRoom(heavy), false);
  assert.equal(pastRoom([...heavy, picture("over.png", 1)]), true);
});

void test("while the application takes no picture yet, that is the reason told before any other", () => {
  assert.deepEqual(told("early", { reason: "notReady" }), { reason: "early" });
  assert.deepEqual(told("unopened", { reason: "notReady" }), { reason: "unopened" });
  assert.deepEqual(told(undefined, { reason: "notReady" }), { reason: "notReady" });
  assert.deepEqual(told(undefined, undefined), undefined);
});

void test("the words of a message that was not kept come back after anything written since, as in T3 Code", () => {
  assert.equal(restoredText("", "The form asks this."), "The form asks this.");
  assert.equal(restoredText("  \n", "The form asks this."), "The form asks this.");
  assert.equal(
    restoredText("And one more", "The form asks this."),
    "And one more\n\nThe form asks this.",
  );
});
