// The button that checks the providers again: its words fit beside the heading of the list.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts provider-check-again
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;

const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "provider-check-again");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

for (const language of ["en", "ar"] as const)
  void test(
    `Check again shows its words beside the heading at every window and text size, in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      for (const textSize of ["standard", "larger"] as const) {
        const app = await startApp(freshFolder(`providers-again-${language}-${textSize}`), {
          language,
          appearance: "light",
          textSize,
        });
        try {
          for (const size of SIZES) {
            await setPageSize(app.page, size);
            await openScreen(app.page, "settings");
            const panel = app.page.locator("[data-part=providers]");
            const words = say("settings.providers.refresh");
            const button = panel.getByRole("button", { name: words, exact: true });
            await shown(button.getByText(words, { exact: true }));
            const heading = panel.getByRole("heading", {
              name: say("settings.providers.title"),
              exact: true,
            });
            const [title, again] = [await heading.boundingBox(), await button.boundingBox()];
            assert.ok(title !== null && again !== null);
            const gap = Math.max(title.x - again.x - again.width, again.x - title.x - title.width);
            assert.ok(gap >= 16, `${gap} px beside the heading at ${size.width}, ${textSize}`);
            const oneRow = again.y < title.y + title.height && title.y < again.y + again.height;
            assert.ok(oneRow, `on a row of its own at ${size.width}, ${textSize}`);
            await app.page.screenshot({
              path: join(shots, `${language}-${textSize}-${size.width}.png`),
            });
          }
        } finally {
          await app.close();
        }
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
