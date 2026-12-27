// The hidden window that draws a PDF's pages for a phone (ARCHITECTURE §8), in real Electron: the
// CV ApplyCalm prints in both directions, files PDF.js opens and files it can't. Made-up data only
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts pdf-page
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LIMIT, watchFront } from "./app.ts";
import { drawnPages } from "./draw-run.ts";
import { printed } from "./print-run.ts";

const neverInFront = watchFront();
const given = (name: string) =>
  readFileSync(
    join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures", name),
  );
// An A4 page at 200 dots an inch.
const A4 = { width: 1654, height: 2339 };

/** Draws the CV printed as `name`, fails unless each page is a sharp picture, and gives them. */
async function sharpPages(name: "english" | "arabic") {
  const { pages, after } = await drawnPages(name, await printed(name));
  assert.ok(pages.length > 0);
  assert.equal(after, "noPage");
  for (const { pages: count, width, height, jpeg, dark } of pages) {
    assert.equal(count, pages.length);
    assert.ok(Math.abs(width - A4.width) <= 1 && Math.abs(height - A4.height) <= 2);
    // The words are drawn: a page left blank has no dark place, and a broken one is all dark.
    assert.ok(dark > 0.005 && dark < 0.3, `${name}: ${String(dark)}`);
    // A phone on a home network has it in a moment.
    assert.ok(jpeg.length < 1024 * 1024, String(jpeg.length));
  }
  assert.equal(new Set(pages.map(({ jpeg }) => jpeg)).size, pages.length);
  return pages;
}

void test("every page of a CV printed in arabic becomes a sharp picture", LIMIT, async () => {
  await sharpPages("arabic");
});

void test("a page comes with its words in reading order", LIMIT, async () => {
  const [first, second] = await sharpPages("english");
  assert.match(first?.text ?? "", /^Maya Haddad\s+Frontend engineer/u);
  assert.match(second?.text ?? "", /Corvid Studio/u);
  assert.doesNotMatch(second?.text ?? "", /Maya Haddad/u);
});

void test(
  "a file with a password has no pictures, and an empty page is a white one",
  LIMIT,
  async () => {
    const [locked, blank, readable] = await Promise.all([
      drawnPages("locked", given("locked.pdf")),
      drawnPages("blank", given("blank.pdf")),
      drawnPages("owner-locked", given("owner-locked.pdf")),
    ]);
    assert.deepEqual(locked, { pages: [], after: "unreadable" });
    assert.deepEqual(
      blank.pages.map(({ text, dark }) => [text, dark]),
      [["", 0]],
    );
    // Its password only keeps a reader from changing it.
    assert.ok((readable.pages[0]?.dark ?? 0) > 0);
  },
);

void test("no window came to the front while the tests ran", neverInFront);
