// The smaller parts of the Workspace's thread that follow T3 Code's: the header's title on one
// line, a smooth move to the feed's end, a step that opens, and the line for a change of agent.
// It keeps pictures of them in apps/desktop/dist/e2e/thread-parts.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts thread-parts
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf } from "./messages.ts";
import {
  atEnd,
  detailFacts,
  growNewest,
  lineFacts,
  pressToEnd,
  readBack,
  selectDetail,
  standsStill,
  titleFacts,
} from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "thread-parts",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

type Language = "en" | "ar";
type Page = Awaited<ReturnType<typeof startApp>>["page"];
const SMALLEST = { width: 960, height: 640 } as const;

/** Runs `steps` in a light app in `language`. */
async function inApp(
  name: string,
  language: Language,
  steps: (page: Page) => Promise<void>,
): Promise<void> {
  const app = await startApp(freshFolder(name), { language, appearance: "light" });
  try {
    await steps(app.page);
  } finally {
    await app.close();
  }
}

// T3 Code's header keeps the thread's title on one line, cut with an ellipsis, tells it whole in
// a tooltip, and reads it in the direction of its own words (ChatHeader.tsx).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the header's title keeps to one line, tells a cut role whole and starts where its own words start`,
    LIMIT,
    async () => {
      await inApp(`thread-title-${language}`, language, async (page) => {
        await setPageSize(page, SMALLEST);
        await openScreen(page, "workspace/brightwater");
        await shown(page.locator("[data-part=agent] header h1"));
        const long = await page.evaluate(titleFacts);
        assert.deepEqual(
          { lines: long.lines, cut: long.cut, told: long.told, direction: long.direction },
          { lines: 1, cut: true, told: "Frontend Engineer, Customer Portal", direction: "ltr" },
        );
        await page.screenshot({ path: join(shots, `${language}-title-cut.png`) });
        // An Arabic role reads from the right in either app, and starts on the header's line.
        await openScreen(page, "workspace/waha");
        await shown(page.locator("[data-part=agent] header h1"));
        const arabic = await page.evaluate(titleFacts);
        assert.deepEqual(
          { lines: arabic.lines, cut: arabic.cut, direction: arabic.direction },
          { lines: 1, cut: false, direction: "rtl" },
        );
        assert.equal(arabic.told, arabic.words);
        assert.equal(arabic.fromLine, 0);
        assert.equal(long.fromLine, 0);
        await page.screenshot({ path: join(shots, `${language}-title-arabic.png`) });
      });
    },
  );

// T3 Code's "Scroll to end" goes there with a smooth move, and at once under reduced motion
// (useTimelineFollow.ts, `scrollToEnd(true)`).
void test(
  "Scroll to end moves the feed smoothly and follows what comes on the way, and goes at once under reduced motion",
  LIMIT,
  async () => {
    await inApp("thread-to-end", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      // One frame after the press the feed is on its way, and the button has left.
      const onTheWay = await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
      assert.ok(onTheWay > 0, `${onTheWay} px from the end after one frame`);
      await shownWhen(page, atEnd);
      assert.equal(await toEnd.count(), 0);
      // An entry that grows while the feed is on its way is followed to its new end.
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: true });
      await shownWhen(page, atEnd);
      assert.equal(await toEnd.count(), 0);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      assert.equal(await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false }), 0);
    });
  },
);

// A person who scrolls while the feed is on its way to the end has their place, as with any
// scroll back from the end.
void test("a scroll back during the move to the end keeps the person's place", LIMIT, async () => {
  await inApp("thread-to-end-back", "en", async (page) => {
    const say = messagesOf("en");
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/tallbird");
    const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
    await page.evaluate(readBack, 300);
    await shown(toEnd);
    await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
    await page.evaluate(readBack, 200);
    await shown(toEnd);
    assert.equal(await page.evaluate(atEnd), false);
  });
});

// Chromium ended the wheel's scroll and went on with the move, so "Scroll to end" showed over a
// feed that was still on its way. The wheel now stops the move, as it does a scroll by hand.
void test(
  "a wheel turned during the move to the end stops it there, also while an entry grows",
  LIMIT,
  async () => {
    await inApp("thread-to-end-wheel", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      const feed = await page.locator("[data-part=feed]").boundingBox();
      assert.ok(feed !== null);
      await page.mouse.move(feed.x + feed.width / 2, feed.y + feed.height / 2);
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
      await page.mouse.wheel(0, -400);
      await page.evaluate(growNewest);
      await shown(toEnd);
      assert.equal(await page.evaluate(standsStill), true);
      assert.equal(await page.evaluate(atEnd), false);
    });
  },
);

/** Fernbrook's run that filled the form, the fourth of its five, whose steps the tests read. */
const filling = (page: Page) => page.locator("[data-part=run]").nth(3);

async function openFilling(page: Page): Promise<void> {
  await openScreen(page, "workspace/fernbrook");
  await filling(page).getByRole("button").first().click();
  await shown(filling(page).locator("[data-part=step]").first());
}

// T3 Code's work row opens with a press, Enter or Space, its chevron turns and its label wraps
// in full. A row with no more to show than its line is no button (TimelineWorkEntryRow.tsx).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a step whose detail is cut opens to show it whole, by a press and by the keys`,
    LIMIT,
    async () => {
      await inApp(`thread-step-${language}`, language, async (page) => {
        const say = messagesOf(language);
        await openFilling(page);
        const steps = filling(page).locator("[data-part=step]");
        const saved = steps.filter({ hasText: say("feed.usedSaved") });
        const opens = saved.getByRole("button");
        await shown(opens);
        assert.equal(await opens.getAttribute("aria-expanded"), "false");
        const words = say("feed.usedSaved");
        assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
        // A step with nothing after its words opens nothing.
        const plain = steps.filter({ hasText: say("feed.filledContact") });
        assert.equal(await plain.getByRole("button").count(), 0);
        await opens.click();
        await shown(saved.locator("[aria-expanded=true]"));
        const open = await page.evaluate(detailFacts, words);
        assert.ok(open.lines > 1, `${open.lines} lines`);
        assert.equal(open.cut, false);
        await page.screenshot({ path: join(shots, `${language}-step-open.png`) });
        // A press on words the person has selected in the open step leaves it open.
        await page.evaluate(selectDetail, words);
        await saved.locator("bdi").click();
        assert.equal(await opens.getAttribute("aria-expanded"), "true");
        await opens.focus();
        await page.keyboard.press("Enter");
        await shown(saved.locator("[aria-expanded=false]"));
        assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
        await page.keyboard.press("Space");
        await shown(saved.locator("[aria-expanded=true]"));
        // An open step is still open when its run is folded and opened again, as T3 Code's is.
        const fold = filling(page).getByRole("button").first();
        await fold.click();
        await shown(saved, { state: "detached" });
        await fold.click();
        await shown(saved.locator("[aria-expanded=true]"));
      });
    },
  );

// T3 Code draws a handoff as a divider in the timeline's middle, and a switch inside one harness
// as what changed and no more (V2LifecycleRow.tsx, `HandoffRow` and `ModelSwitchRow`).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a change of agent is a line in the feed's middle, and a change inside one account names what changed alone`,
    LIMIT,
    async () => {
      await inApp(`thread-agent-${language}`, language, async (page) => {
        const say = messagesOf(language);
        await openScreen(page, "workspace/kestrel/reasoning");
        const lines = page.locator("[data-part=agent-changed]");
        await shown(lines.nth(1));
        const account = lines.nth(0);
        await shown(account.getByText(say("feed.agentChanged")));
        await shown(account.getByText("Work"));
        await shown(account.getByText("gpt-6.2-astra"));
        const inside = lines.nth(1);
        const high = say("settings.providers.effort.high");
        const fast = say("settings.providers.speed.fast");
        const low = say("settings.providers.effort.low");
        const standard = say("settings.providers.speed.standard");
        assert.equal(
          await inside.locator("p").textContent(),
          `${say("feed.agentChanged")}${high}${fast}${low}${standard}`,
        );
        const [first, second] = await page.evaluate(lineFacts);
        assert.ok(first !== undefined && second !== undefined);
        for (const facts of [first, second]) {
          assert.ok(Math.abs(facts.before - facts.after) <= 1, JSON.stringify(facts));
          assert.ok(facts.before >= 32, JSON.stringify(facts));
        }
        // What the line is, "Agent changed", is drawn on the first and only read out on the second.
        assert.ok(first.label > 16, JSON.stringify(first));
        assert.ok(second.label <= 1, JSON.stringify(second));
        await page.screenshot({ path: join(shots, `${language}-agent-lines.png`) });
      });
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
