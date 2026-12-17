import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, shown, startApp, watchFront } from "./app.ts";
import { addToFeed, counted, drawn, fieldOf, findFacts, openFind } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/find-address");
mkdirSync(shots, { recursive: true });

/** A sliver of the match can show even when the person cannot read a single letter. */
function clipAddress(box: Element, edge: "top" | "bottom") {
  const text = box.firstChild;
  if (!(text instanceof Text)) throw new Error("No address in the site card");
  const range = new Range();
  const start = text.data.indexOf("marsh");
  range.setStart(text, start);
  range.setEnd(text, start + "marsh".length);
  const view = box.getBoundingClientRect();
  const hit = range.getBoundingClientRect();
  box.scrollTop += edge === "top" ? hit.bottom - view.top - 2 : hit.top - view.bottom + 2;
  const placed = range.getBoundingClientRect();
  return {
    top: box.scrollTop,
    showing: Math.min(placed.bottom, view.bottom) - Math.max(placed.top, view.top),
  };
}

for (const language of ["en", "ar"] as const) {
  for (const edge of ["top", "bottom"] as const) {
    void test(
      `in ${language}, Find passes a match cut by the address box's ${edge} edge`,
      LIMIT,
      async () => {
        const app = await startApp(freshFolder(`find-address-${language}-${edge}`), {
          language,
          appearance: language === "en" ? "light" : "dark",
        });
        const say = messagesOf(language);
        try {
          const { page } = app;
          await openScreen(page, "workspace/kestrel");
          const address = page.getByRole("region", { name: say("site.address") });
          await shown(address);
          await address.evaluate((box) => {
            box.textContent = `https://apply.workable.com/job?id=${"7".repeat(700)}&team=marsh&state=${"8".repeat(700)}`;
          });
          await addToFeed(page, '<p id="message">team=marsh</p>');
          await drawn(page);
          await openFind(page, say);
          const before = await address.evaluate(clipAddress, edge);
          assert.ok(before.showing > 0 && before.showing < 4, JSON.stringify(before));
          await fieldOf(page, say).fill("marsh");
          await counted(page, 2);
          const facts = await findFacts(page);
          assert.deepEqual(facts.inHandIn, ["message"]);
          assert.ok(facts.inView);
          assert.equal(await address.evaluate((box) => box.scrollTop), before.top);
          await page.keyboard.press("Shift+Enter");
          await counted(page, 2, 1);
          assert.ok((await findFacts(page)).inView);
          assert.notEqual(await address.evaluate((box) => box.scrollTop), before.top);
          await page.screenshot({ path: join(shots, `${language}-${edge}.png`) });
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("the app never came to the front while the tests ran", neverInFront);
