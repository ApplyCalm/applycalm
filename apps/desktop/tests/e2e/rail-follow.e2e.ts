// Where a press on the turn rail meets the feed's own moves: a second press at once, a scroll's
// end still owed from before the press, and an end that falls between two pixels.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts rail-follow
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, shown, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { arrived, railFacts } from "./rail-steps.ts";

const neverInFront = watchFront();
const say = messagesOf("en");

type Page = Awaited<ReturnType<typeof startApp>>["page"];

/** Runs `steps` on Saffron's Workspace, which opens at its end, in a light, English app. */
async function onSaffron(name: string, steps: (page: Page) => Promise<void>): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await openScreen(app.page, "workspace/saffron");
    await shown(app.page.locator("[data-part=rail]"));
    await steps(app.page);
  } finally {
    await app.close();
  }
}

/** Presses the strip at each of `strips` in turn, with no frame between the presses. */
function pressEach(strips: readonly number[]): void {
  const marks = document.querySelector("[data-part=rail-marks]");
  for (const strip of strips) {
    const box = marks?.querySelectorAll("[data-mark]")[strip]?.getBoundingClientRect();
    if (marks === null || marks === undefined || box === undefined)
      throw new Error("The page has no rail");
    marks.dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 1, clientX: box.x + 1, clientY: box.y + 1 }),
    );
  }
}

void test(
  "a second press at once, on the mark the feed stands at, keeps the feed there",
  LIMIT,
  async () => {
    await onSaffron("rail-press-twice", async (page) => {
      await page.evaluate(pressEach, [2]);
      await arrived(page, 2, 24);
      // The first press starts a smooth move, and the second one comes before it has moved.
      await page.evaluate(pressEach, [0, 2]);
      await drawn(page);
      await drawn(page);
      await arrived(page, 2, 24);
    });
  },
);

interface Owed {
  /** How far from its end the feed stood when the first scroll's end was told. */
  readonly fromEnd: number;
  /** How far under the feed's top the pressed mark's entry started then. */
  readonly under: number;
}

/**
 * Moves the feed ten px by a write, as the feed's own move to its end is, and presses the strip
 * at `strip` before that write's events are sent. At the first end of a scroll it notes where the
 * feed stood, and adds an entry to the feed, as a turn that is still writing does.
 */
function pressAfterWrite(strip: number): void {
  const feed = document.querySelector("[data-part=feed]");
  const mark = document.querySelectorAll("[data-part=rail-marks] [data-mark]")[strip];
  const entry = feed?.querySelector(
    `ol > li:nth-child(${Number(mark?.getAttribute("data-mark")) + 1})`,
  );
  if (feed === null || feed === undefined || entry === null || entry === undefined)
    throw new Error("The page has no rail");
  feed.scrollTop -= 10;
  feed.addEventListener(
    "scrollend",
    () => {
      const owed: Owed = {
        fromEnd: feed.scrollHeight - feed.scrollTop - feed.clientHeight,
        under: Math.round(entry.getBoundingClientRect().top - feed.getBoundingClientRect().top),
      };
      Reflect.set(window, "railOwed", owed);
      const grown = document.createElement("li");
      grown.textContent = "a line that came as the feed moved";
      feed.firstElementChild?.append(grown);
    },
    { once: true },
  );
  const box = mark?.getBoundingClientRect();
  document.querySelector("[data-part=rail-marks]")?.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      detail: 1,
      clientX: (box?.x ?? 0) + 1,
      clientY: (box?.y ?? 0) + 1,
    }),
  );
}

void test(
  "the end of a scroll from before a press does not send the feed back to its end",
  LIMIT,
  async () => {
    await onSaffron("rail-owed-end", async (page) => {
      await page.evaluate(pressAfterWrite, 1);
      await arrived(page, 1, 24);
      // The test holds only if a scroll's end came with the feed near its end and not yet there.
      const owed: unknown = await page.evaluate(() => Reflect.get(window, "railOwed"));
      assert.ok(typeof owed === "object" && owed !== null && "fromEnd" in owed && "under" in owed);
      assert.ok(Number(owed.fromEnd) <= 40, `the first end came ${String(owed.fromEnd)} px away`);
      assert.notEqual(owed.under, 24);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }));
    });
  },
);

void test(
  "a press the feed reaches at once ends, though the end of an earlier scroll was owed",
  LIMIT,
  async () => {
    await onSaffron("rail-owed-at-once", async (page) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      // The last mark's entry cannot come to the top, so the press goes to the feed's end.
      await page.evaluate(pressAfterWrite, 4);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }), { state: "detached" });
      await drawn(page);
      assert.ok((await railFacts(page)).fromEnd <= 1, "the feed did not follow its new entry");
    });
  },
);

/**
 * Ends the feed with an entry a part of a pixel tall, so that its end can fall between two
 * pixels, and says how far the feed then stands from the end its scrollHeight tells, once it has
 * followed.
 */
async function endWith(part: number): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.firstElementChild;
  if (feed === null || feed === undefined || list === null || list === undefined)
    throw new Error("The page has no feed");
  const pane = feed.parentElement;
  const entry = list.querySelector("li[data-part-pixel]") ?? document.createElement("li");
  if (!(entry instanceof HTMLElement) || pane === null) throw new Error("The entry is no element");
  // A feed half a pixel tall at its foot has one end by both counts, so the pane takes a whole height.
  pane.style.flex = "none";
  pane.style.height = "400px";
  entry.setAttribute("data-part-pixel", "");
  entry.textContent = "a line that came later";
  entry.style.height = `${24 + part}px`;
  list.append(entry);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return feed.scrollHeight - feed.clientHeight - feed.scrollTop;
}

void test(
  "a press on the last mark, with the feed at an end between two pixels, still follows",
  LIMIT,
  async () => {
    await onSaffron("rail-half-pixel", async (page) => {
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      // Some part of a pixel leaves the feed a whole pixel short of the end scrollHeight tells.
      const gaps: number[] = [];
      for (const part of [0.5, 0.25, 0.75]) {
        if (gaps.at(-1) === 1) break;
        gaps.push(await page.evaluate(endWith, part));
      }
      assert.equal(gaps.at(-1), 1, `the feed stood ${gaps.join(", ")} px from its told end`);
      await page.evaluate(pressEach, [4]);
      await drawn(page);
      await drawn(page);
      await shown(toEnd, { state: "detached" });
      // The mark's entry is too short to come to the feed's top, so the press went to the end.
      assert.notEqual((await railFacts(page)).under[4], 24);
      await page.locator("[data-part=feed] > ol").evaluate((list) => {
        const entry = document.createElement("li");
        entry.textContent = "a line that came later";
        list.append(entry);
      });
      await drawn(page);
      assert.ok((await railFacts(page)).fromEnd <= 1, "the feed did not follow its new entry");
    });
  },
);

/** Presses the strip at `strip`, and at the first scroll takes away every entry after its own. */
function pressAsItShrinks(strip: number): void {
  const feed = document.querySelector("[data-part=feed]");
  const marks = document.querySelector("[data-part=rail-marks]");
  const mark = marks?.querySelectorAll("[data-mark]")[strip];
  const box = mark?.getBoundingClientRect();
  if (feed === null || marks === null || marks === undefined || box === undefined)
    throw new Error("The page has no rail");
  const after = `ol > li:nth-child(n + ${Number(mark?.getAttribute("data-mark")) + 2})`;
  feed.addEventListener(
    "scroll",
    () => {
      for (const entry of feed.querySelectorAll(after))
        if (entry instanceof HTMLElement) entry.style.display = "none";
    },
    { once: true },
  );
  marks.dispatchEvent(
    new MouseEvent("click", { bubbles: true, detail: 1, clientX: box.x + 1, clientY: box.y + 1 }),
  );
}

void test(
  "a feed that shrinks under a press stops at its new end, and follows it again",
  LIMIT,
  async () => {
    await onSaffron("rail-shrinks", async (page) => {
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await page.evaluate(pressAsItShrinks, 1);
      // The mark's entry is the last one now, and too short to come to the feed's top.
      await shown(toEnd, { state: "detached" });
      const there = await railFacts(page);
      assert.ok(there.fromEnd <= 1, `the feed stood ${there.fromEnd} px from its end`);
      assert.notEqual(there.under[1], 24);
      await page.locator("[data-part=feed] > ol").evaluate((list) => {
        const entry = document.createElement("li");
        entry.textContent = "a line that came later";
        list.append(entry);
      });
      await drawn(page);
      assert.ok((await railFacts(page)).fromEnd <= 1, "the feed did not follow its new entry");
    });
  },
);

void test("the app was never in front", () => {
  neverInFront();
});
