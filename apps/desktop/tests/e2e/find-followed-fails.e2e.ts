// What Find jobs says of followed employers when something fails, in the real app (ARCHITECTURE §6.6):
// they can't be read or take long, another AI is at work than the question named, and an undo is not
// saved. The calls that fail are cued, and every list is made up (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-followed-fails
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ensureFollowedLook } from "@applycalm/core/followed-looks";
import { beginRead, endLook, keepRead } from "@applycalm/core/job-looks";
import { endRead } from "@applycalm/core/look-more";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { FIND_CHANNELS } from "../../src/shared/find-jobs.ts";
import { SCOUT_CHANNELS } from "../../src/shared/scout.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { followedBefore, standIn, WORDS } from "./find-followed-steps.ts";
import { jobRow, type Language, savePerson, SITE } from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/find-followed-fails");
mkdirSync(shots, { recursive: true });
const EXACT = { exact: true } as const;

/** Reads a page with one job into the list of followed employers, as the person did before. */
function readBefore(userData: string, language: Language, origin: string) {
  const { painter, millpond } = WORDS[language];
  const job = {
    ...painter,
    address: `${origin}/jobs.ashbyhq.com/millpond/m-1`,
    company: millpond,
    pay: "",
    words: painter.title,
    wishes: {},
    facts: [],
  };
  const reading = Effect.gen(function* () {
    const search = yield* ensureFollowedLook("Maps", []);
    const page = { address: `${origin}/board`, title: "Map board", profile: "work" };
    yield* beginRead(search, page);
    const counts = { total: null, unlinked: 0, onPage: 1, leftOnPage: 0 };
    yield* keepRead(search, { ...counts, jobs: [job], questions: [] });
    yield* endRead(search, "end");
    yield* endLook(search, { stage: "done" });
    return search;
  });
  const layer = storageLayer(join(userData, "workspace"));
  return Effect.runPromise(Effect.provide(reading, layer));
}

const says = (page: Page, words: string) => page.evaluate((said) => console.log(said), words);

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly button: (name: string) => Locator;
  readonly picture: (name: string) => Promise<unknown>;
}

/** The employers take long to read, and then can't be. */
async function neverRead({ page, say, button, picture }: Way) {
  const dialog = page.getByRole("dialog");
  await goTo(page, "#find");
  await shown(button(say("findFollowed.press")));
  await says(page, ANSWERS + JSON.stringify({ channel: SCOUT_CHANNELS.list }));
  await button(say("findFollowed.press")).click();
  await shown(dialog.getByText(say("findFollowed.loading")));
  await picture("loading");
  await dialog.getByRole("button", { name: say("findFollowed.close"), ...EXACT }).click();
  await says(page, `${FAILS}${SCOUT_CHANNELS.list}`);
  await goTo(page, "#my-profile");
  await goTo(page, "#find");
  await shown(page.getByText(say("employers.readFailed")));
  await shown(button(say("findJobs.tryAgain")));
  await picture("unread");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, each failure around followed employers says so and leads on`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-followed-fails-${language}`);
      const systems = await standIn(language);
      await followedBefore(userData, language);
      const search = await readBefore(userData, language, systems.origin);
      const main = join(import.meta.dirname, "limit-main.ts");
      const cues = { APPLYCALM_JOB_SYSTEMS: systems.origin, siteHere: SITE, main };
      const app = await startApp(userData, { language, appearance }, cues);
      const { page } = app;
      const say = messagesOf(language);
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const button = (name: string) => page.locator("main").getByRole("button", { name, ...EXACT });
      const dialog = page.getByRole("dialog");
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await savePerson(page, language);
        await goTo(page, `#find/${String(search)}`);
        const { painter, millpond } = WORDS[language];
        const follow = { name: `\u2068${millpond}\u2069` };
        await jobRow(page, painter.title)
          .getByRole("button", { name: say("findFollowed.follow", follow) })
          .click();
        const line = page.locator("[data-part=just-followed]");
        await shown(line);
        await says(page, `${FAILS}${SCOUT_CHANNELS.stop}`);
        await line.getByRole("button", { name: say("findFollowed.undoNamed", follow) }).click();
        await shown(page.getByText(say("findJobs.look.saveFailed")));
        // It can be pressed again.
        assert.ok(await line.isVisible());
        await picture("undo");

        const answer = { kind: "refused", why: "agentChanged" };
        await says(page, ANSWERS + JSON.stringify({ channel: FIND_CHANNELS.here, answer }));
        await button(say("findAgain.press")).click({ timeout: STEP_MS });
        const three = new Intl.PluralRules(language).select(3);
        await dialog
          .getByRole("button", { name: say(`findFollowed.compare_${three}`, { n: "3" }), ...EXACT })
          .click();
        await shown(dialog.getByText(say("findFollowed.agentChanged")));
        assert.equal(await page.locator("[data-part=find-here-trouble]").count(), 0);
        await picture("changed");
        await dialog.getByRole("button", { name: say("findJobs.site.no"), ...EXACT }).click();
        await shown(dialog, { state: "detached" });

        await neverRead({ page, say, button, picture });
      } catch (error) {
        await picture("failed");
        throw error;
      } finally {
        await app.close();
        systems.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
