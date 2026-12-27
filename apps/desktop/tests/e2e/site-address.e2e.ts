// The site card's address and the button that opens it, side by side in every text size. The words
// of the button stand level with the first line of the address, and the row is no taller than the
// taller of the two.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/site-address");
mkdirSync(shots, { recursive: true });

const ADDRESSES = {
  short: "jobs.example/apply",
  long: `https://jobs.example/apply?role=support-engineer&from=${"careers-".repeat(60)}`,
};

const CASES = ["standard", "large", "larger"].flatMap((size) =>
  Object.entries(ADDRESSES).map(([length, text]) => ({ size, length, text })),
);

/** How far the middle of the address's first line stands from the button's words, and the heights. */
function measured(box: Element) {
  const button = box.parentElement?.querySelector("button");
  if (!button?.lastChild) throw new Error("No button beside the address");
  const [address = 0, words = 0] = [box, button.lastChild].map((held) => {
    const range = new Range();
    range.selectNodeContents(held);
    const line = range.getClientRects()[0];
    if (line === undefined) throw new Error("Nothing is drawn");
    return line.top + line.height / 2;
  });
  return {
    apart: Math.abs(address - words),
    row: box.parentElement?.getBoundingClientRect().height,
    box: box.getBoundingClientRect().height,
    button: button.getBoundingClientRect().height,
  };
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `the site card's button stands level with its address in ${language}`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`site-address-${language}`), { language, appearance });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await openScreen(page, "workspace/kestrel");
        const address = page.getByRole("region", { name: messagesOf(language)("site.address") });
        for (const { size, length, text } of CASES) {
          await page.evaluate((to) => {
            document.documentElement.dataset["textSize"] = to;
          }, size);
          await address.evaluate((box, to) => {
            box.textContent = to;
          }, text);
          await shown(address);
          await page.screenshot({ path: join(shots, `${language}-${size}-${length}.png`) });
          const now = await address.evaluate(measured);
          const said = `${size}, ${length}: ${JSON.stringify(now)}`;
          assert.ok(now.apart <= 0.5, said);
          assert.equal(now.row, Math.max(now.box, now.button), said);
          if (length === "short") assert.equal(now.row, now.button, said);
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
