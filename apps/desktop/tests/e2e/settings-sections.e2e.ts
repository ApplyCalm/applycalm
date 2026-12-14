// Each Settings section keeps its work while another one shows, as each did when Settings was one
// page: a Remove that failed keeps its word, and an export keeps the folder it made. The test
// leaves Browser and Your data for another section and finds each one's own part still there,
// hidden while away. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-sections
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const LANGUAGES = ["en", "ar"] as const satisfies readonly Language[];

/** The name each section has in the window's list of sections. */
const NAMES = {
  general: "settings.general.title",
  browser: "settings.browser.title",
  data: "settings.data.nav",
  advanced: "settings.advanced.title",
} as const;

interface Visit {
  /** The heading of the part that must be kept. */
  readonly heading: string;
  readonly home: keyof typeof NAMES;
  readonly away: keyof typeof NAMES;
}

/** Opens `home`, leaves it for `away`, comes back, and finds the part under `heading` kept. */
async function keptAcross(page: Page, say: Say, { heading, home, away }: Visit) {
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  const open = (section: keyof typeof NAMES) =>
    settings
      .getByRole("navigation", { name: say("settings.sections") })
      .getByRole("link", { name: say(NAMES[section]), exact: true })
      .click();
  const part = settings.getByRole("heading", { name: say(heading), exact: true });
  await open(home);
  await shown(part);
  const before = await part.elementHandle();
  await open(away);
  await shown(settings.locator(`[data-section="${away}"]`));
  assert.equal(await part.isVisible(), false);
  await open(home);
  await shown(part);
  const after = await part.elementHandle();
  assert.equal(await page.evaluate(([a, b]) => a === b, [before, after] as const), true);
}

for (const language of LANGUAGES)
  void test(
    `in ${language}, Browser and Your data keep their parts while another section shows`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-sections-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await app.page.evaluate(() => {
          location.hash = "settings";
        });
        const sites = {
          heading: "settings.sites.title",
          home: "browser",
          away: "general",
        } as const;
        await keptAcross(app.page, say, sites);
        const data = { heading: "settings.data.title", home: "data", away: "advanced" } as const;
        await keptAcross(app.page, say, data);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
