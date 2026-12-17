// The edges of find in the Workspace's feed, which the council of 2026-12-09 walked: words found
// as they show, a match under the bar, the match in hand kept, and a feed held near its end.
// It keeps a picture of the feed's first lines under the bar in apps/desktop/dist/e2e/find-edges.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-edges
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, openScreen, shown, startApp, watchFront } from "./app.ts";
import {
  addToFeed,
  closed,
  counted,
  drawn,
  fieldOf,
  findFacts,
  heard,
  openFind,
} from "./find-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "find-edges",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const say = messagesOf("en");

/** Runs `steps` on a drawn screen of a light, English app with the find bar open. */
async function withFind(
  name: string,
  screen: string,
  steps: (page: Awaited<ReturnType<typeof startApp>>["page"]) => Promise<void>,
): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await openScreen(app.page, screen);
    await openFind(app.page, say);
    await steps(app.page);
  } finally {
    await app.close();
  }
}

// Made-up words no drawn feed holds.
const WORDS = [
  '<p class="flex gap-2"><span>zorvex</span><span>quillan</span></p>',
  '<p><del class="block">brindle</del><ins class="block">ostrava</ins></p>',
  "<p>two  wide\n   gaps <b>in</b>line</p>",
  "<pre>first row\nsecond row</pre>",
  "<p hidden>hiddenword</p>",
  '<p>status <span id="cutword" class="truncate">averyveryverylongaddress</span></p>',
  '<p><button type="button">pressword</button> <label>labelword</label></p>',
].join("");

void test("words are found as the page shows them", LIMIT, async () => {
  await withFind("find-as-shown", "workspace/tallbird", async (page) => {
    await addToFeed(page, WORDS);
    // A part of a line kept to one line, 40 px wide. The page takes no style from markup.
    await page.locator("#cutword").evaluate((part) => {
      if (!(part instanceof HTMLElement)) return;
      part.style.display = "inline-block";
      part.style.width = "2.5rem";
      part.style.verticalAlign = "bottom";
    });
    const found = async (phrase: string, of: number): Promise<string[]> => {
      await fieldOf(page, say).fill(phrase);
      await counted(page, of);
      return (await findFacts(page)).inHand;
    };
    // Parts drawn apart are apart for find, whatever their elements are.
    assert.deepEqual(await found("zorvex", 1), ["zorvex"]);
    assert.equal((await findFacts(page)).still, true);
    assert.deepEqual(await found("zorvexquillan", 0), []);
    assert.deepEqual(await found("brindleostrava", 0), []);
    // Spaces and a line break the page draws as one space are one space, and a mark spans them.
    assert.deepEqual(await found("two wide gaps inline", 1), ["two  wide\n   gaps inline"]);
    // A line break that is drawn ends the line.
    assert.deepEqual(await found("row second", 0), []);
    assert.deepEqual(await found("second row", 1), ["second row"]);
    assert.deepEqual(await found("hiddenword", 0), []);
    // A match that ends in the cut part of a line kept to one line does not show.
    assert.deepEqual(await found("status a", 1), ["status a"]);
    assert.deepEqual(await found("status averyveryverylong", 0), []);
    // A button's words are its own, and a label's are words of the page.
    assert.deepEqual(await found("pressword", 0), []);
    assert.deepEqual(await found("labelword", 1), ["labelword"]);
  });
});

void test("a match in the feed's first lines shows under the bar", LIMIT, async () => {
  await withFind("find-first-line", "workspace/kestrel/stopped", async (page) => {
    await fieldOf(page, say).fill("kestrelmaps.com");
    await counted(page, 1, 1);
    const facts = await findFacts(page);
    assert.deepEqual({ top: facts.top, inView: facts.inView }, { top: 0, inView: true });
    await page.screenshot({ path: join(shots, "find-first-lines.png") });
  });
});

const MATCH = (id: string): string => `<p id="${id}">a pellwick here</p>`;

void test("the match in hand stays the same one when a match before it goes", LIMIT, async () => {
  await withFind("find-kept", "workspace/tallbird", async (page) => {
    await addToFeed(page, MATCH("one") + MATCH("two") + MATCH("three"));
    await addToFeed(page, MATCH("four"));
    await addToFeed(page, MATCH("five"));
    await fieldOf(page, say).fill("pellwick");
    await counted(page, 5);
    const inHand = async (): Promise<string[]> => (await findFacts(page)).inHandIn;
    const stepTo = async (id: string): Promise<void> => {
      for (let step = 0; step < 5 && (await inHand())[0] !== id; step += 1)
        await page.keyboard.press("Enter");
      assert.deepEqual(await inHand(), [id]);
    };
    // An earlier match of the same entry goes.
    await stepTo("two");
    await page.locator("#one").evaluate((line) => line.remove());
    await counted(page, 4, 1);
    assert.deepEqual(await inHand(), ["two"]);
    // A whole entry above goes.
    await stepTo("five");
    await page.locator("#four").evaluate((line) => line.closest("li")?.remove());
    await counted(page, 3, 3);
    assert.deepEqual(await inHand(), ["five"]);
    // The match in hand itself goes, and the next one takes its place.
    await stepTo("two");
    await page.locator("#two").evaluate((line) => line.remove());
    await counted(page, 2, 1);
    assert.deepEqual(await inHand(), ["three"]);
  });
});

void test("a held feed near its end keeps its place when an entry above grows", LIMIT, async () => {
  await withFind("find-held-end", "workspace/tallbird", async (page) => {
    const feed = page.locator("[data-part=feed]");
    // A scroll within the distance that counts as the end, with find open.
    await feed.evaluate((part) => {
      part.scrollTop -= 10;
    });
    await drawn(page);
    const lastTop = () =>
      feed.evaluate((part) =>
        Math.round(part.querySelector("ol > li:last-child")?.getBoundingClientRect().top ?? 0),
      );
    const before = await lastTop();
    await addToFeed(page, "<p>one</p><p>two</p><p>three</p>", "start");
    await drawn(page);
    assert.equal(await lastTop(), before);
  });
});

void test("each search and step is said anew, though its count is the same", LIMIT, async () => {
  await withFind("find-said", "workspace/kestrel/stopped", async (page) => {
    await fieldOf(page, say).fill("kestrelmaps.com");
    await counted(page, 1, 1);
    const live = page.locator("[data-part=find] [aria-live]");
    await heard(page, say("find.said", { at: "1", of: "1" }));
    const said = await live.evaluateHandle((region) => region.firstChild);
    await page.keyboard.press("Enter");
    await heard(page, say("find.said", { at: "1", of: "1" }));
    assert.equal(await said.evaluate((node) => node?.isConnected ?? false), false);
  });
});

void test(
  "a phrase's outcome is said once the typing settles, and not per letter",
  LIMIT,
  async () => {
    await withFind("find-settle", "workspace/kestrel/stopped", async (page) => {
      // The letter and the reading of what is said are one step of the page, so no time passes.
      const atOnce = await fieldOf(page, say).evaluate((field) => {
        // The field's own setter, so the page hears the letter as it hears one typed.
        Reflect.set(HTMLInputElement.prototype, "value", "kestrelmaps.com", field);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        return {
          count: document.querySelector("[data-part=find-count]")?.textContent ?? null,
          said: document.querySelector("[data-part=find] [aria-live]")?.textContent ?? null,
        };
      });
      assert.deepEqual(atOnce, { count: "1/1", said: "" });
      await heard(page, say("find.said", { at: "1", of: "1" }));
    });
  },
);

void test(
  "Escape closes find from the feed's words, and an input method keeps its own",
  LIMIT,
  async () => {
    await withFind("find-escape", "workspace/kestrel/stopped", async (page) => {
      const bars = page.locator("[data-part=find]");
      // An input method's Escape reaches the page with the key code 229.
      await fieldOf(page, say).evaluate((field) => {
        const press = { key: "Escape", keyCode: 229, bubbles: true, cancelable: true };
        field.dispatchEvent(new KeyboardEvent("keydown", press));
      });
      // Escape with the focus in the sidebar is the sidebar's.
      await page.locator("nav a").first().focus();
      await page.keyboard.press("Escape");
      await drawn(page);
      assert.equal(await bars.count(), 1);
      // A click on the feed's words leaves the focus nowhere, and Escape still closes find.
      await page.locator("[data-part=feed] [data-from=person]").first().click();
      assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
      await page.keyboard.press("Escape");
      await closed(page);
    });
  },
);

void test("the shortcut waits while a menu is open, wherever the focus is", LIMIT, async () => {
  await withFind("find-menu-focus", "workspace/tallbird", async (page) => {
    await page.locator("[data-part=agent] [data-part=status]").click();
    await shown(page.getByRole("option").first());
    // The press comes from outside the menu, as from a part that kept the focus.
    const taken = await page.evaluate(() => {
      const mac = navigator.platform.startsWith("Mac");
      const press = { key: "f", code: "KeyF", metaKey: mac, ctrlKey: !mac, bubbles: true };
      document.getElementById("composer")?.dispatchEvent(new KeyboardEvent("keydown", press));
      return document.activeElement?.getAttribute("role") === "searchbox";
    });
    assert.equal(taken, false);
  });
});

void test(
  "a feed let go at its end shows the entry that came while find was open",
  LIMIT,
  async () => {
    await withFind("find-let-go", "workspace/tallbird", async (page) => {
      // A short entry leaves the feed within the distance that counts as its end.
      await addToFeed(page, "<p>short</p>");
      await drawn(page);
      await page.keyboard.press("Escape");
      await closed(page);
      await drawn(page);
      const left = await page
        .locator("[data-part=feed]")
        .evaluate((feed) => Math.round(feed.scrollHeight - feed.scrollTop - feed.clientHeight));
      assert.ok(left <= 1, `the feed stands ${left} px short of its end`);
    });
  },
);

void test("opening and closing find leave the feed's end where it is", LIMIT, async () => {
  const app = await startApp(freshFolder("find-end-kept"), { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await openScreen(page, "workspace/tallbird");
    const lastEnd = () =>
      page
        .locator("[data-part=feed] > ol > li:last-child")
        .evaluate((entry) => Math.round(entry.getBoundingClientRect().bottom));
    const before = await lastEnd();
    await openFind(page, say);
    await drawn(page);
    assert.equal(await lastEnd(), before);
    await page.keyboard.press("Escape");
    await closed(page);
    await drawn(page);
    assert.equal(await lastEnd(), before);
  } finally {
    await app.close();
  }
});

/**
 * Puts a control of the feed at the view's top with its last 10 px showing, under the bar, and
 * gives it the focus. Chromium brings such a control to the nearest edge.
 */
async function focusUnderBar(): Promise<{ control: number; bar: number }> {
  const feed = document.querySelector("[data-part=feed]");
  const bar = document.querySelector("[data-part=find]");
  if (!(feed instanceof HTMLElement) || bar === null) throw new Error("The page has no find bar");
  const top = feed.getBoundingClientRect().top - feed.scrollTop;
  const control = [...feed.querySelectorAll("button")].find((button) => {
    const box = button.getBoundingClientRect();
    return box.height > 0 && box.top - top > 150 && box.bottom - top < feed.scrollTop - 150;
  });
  if (control === undefined) throw new Error("The feed has no control far from both of its ends");
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = control.getBoundingClientRect().bottom - top - 10;
  });
  control.focus();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return {
    control: Math.round(control.getBoundingClientRect().top),
    bar: Math.round(bar.getBoundingClientRect().bottom),
  };
}

void test(
  "a control the keyboard reaches at the feed's top stays clear of the bar",
  LIMIT,
  async () => {
    await withFind("find-focus-clear", "workspace/tallbird", async (page) => {
      const edges = await page.evaluate(focusUnderBar);
      assert.ok(
        edges.control >= edges.bar,
        `the control at ${edges.control} px, the bar to ${edges.bar}`,
      );
    });
  },
);

void test("a font that comes late counts the cut lines again", LIMIT, async () => {
  await withFind("find-late-font", "workspace/tallbird", async (page) => {
    await addToFeed(page, '<p id="cut" class="truncate">a long line that ends in pellwick</p>');
    await fieldOf(page, say).fill("pellwick");
    await counted(page, 1, 1);
    // The line is cut short with no change of the feed's words or size, as a wider font cuts it.
    await page.locator("#cut").evaluate((line) => {
      const entry = line.closest("li");
      if (entry !== null) entry.style.width = "6rem";
      document.fonts.dispatchEvent(new Event("loadingdone"));
    });
    await counted(page, 0);
  });
});

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, Find starts on the visible message before a hidden site address match`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`find-site-${language}`), {
        language,
        appearance: language === "en" ? "light" : "dark",
      });
      const words = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel");
        const address = page.getByRole("region", { name: words("site.address") });
        await shown(address);
        await address.evaluate((box) => {
          box.textContent = `https://apply.workable.com/job?state=${"7".repeat(1500)}&team=marsh`;
        });
        await openFind(page, words);
        await addToFeed(page, '<p id="later">job?state … team=marsh</p>');
        await addToFeed(page, `<p>${"Kestrel Maps ".repeat(150)}</p>`);
        const field = fieldOf(page, words);
        for (const above of [true, false]) {
          await field.clear();
          await address.evaluate((box, offscreen) => {
            const feed = box.closest("[data-part=feed]");
            if (!feed) throw new Error("No feed around the address");
            box.scrollTop = 0;
            const rect = box.getBoundingClientRect();
            const edge = offscreen ? rect.bottom + 1 : rect.top - 72;
            feed.scrollTop += edge - feed.getBoundingClientRect().top;
          }, above);
          await drawn(page);
          await field.fill("team=marsh");
          await counted(page, 2);
          assert.deepEqual((await findFacts(page)).inHandIn, ["later"]);
          assert.equal(await address.evaluate((box) => box.scrollTop), 0);
          if (!above) await page.screenshot({ path: join(shots, `message-${language}.png`) });
          await page.keyboard.press("Shift+Enter");
          await counted(page, 2, 1);
          assert.ok((await findFacts(page)).inView);
          assert.ok(await address.evaluate((box) => box.scrollTop > 0));
          // Now the same address match is visible. A fresh search starts there.
          await field.clear();
          await field.fill("team=marsh");
          await counted(page, 2);
          assert.equal((await findFacts(page)).count, "1/2");
        }
        await page.screenshot({ path: join(shots, `address-${language}.png`) });
        // The first line of the address is now above its box.
        await field.fill("job?state");
        await drawn(page);
        assert.deepEqual((await findFacts(page)).inHandIn, ["later"]);
        await page.keyboard.press("Enter");
        await counted(page, 2, 1);
        assert.deepEqual((await findFacts(page)).inHand, ["job?state"]);
        assert.equal(await address.evaluate((box) => box.scrollTop), 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
