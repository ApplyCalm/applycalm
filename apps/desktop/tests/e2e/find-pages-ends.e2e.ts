// The ends of the web search for pages with jobs, in the real app (ARCHITECTURE §6.6): each says why
// and leads on. The AI and its search are a scripted stand-in (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-pages-ends
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { listCard, listedTurn, scriptTurns, SITE } from "./find-jobs-steps.ts";
import { at, button, forms, main, pageRow, searchTurn } from "./find-pages-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens } from "./profile-steps.ts";

const neverInFront = watchFront();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-pages");
mkdirSync(shots, { recursive: true });

void test(
  "a search that gives nothing leads on: other words, a site, an AI that can",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-pages-ends");
    const limitAt = { said: "You've hit your usage limit. Try again later." };
    scriptTurns(userData, [
      searchTurn("en", { says: "[]" }),
      { calls: [], limitAt },
      { calls: [], waits: true },
      searchTurn("en"),
    ]);
    const settings = { language: "en", appearance: "dark" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    const { page } = app;
    const picture = (name: string) => attachmentShot(page, join(shots, `en-dark-${name}.png`));
    const says = (words: Parameters<Say>[0]) =>
      shown(main(page).getByText(say(words), { exact: true }), { timeout: STEP_MS });
    try {
      await setPageSize(page, { width: 1280, height: 760 });
      await page.goto("applycalm://app/index.html#find");
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Map makers");
      await button(page, say("findJobs.next")).click();
      await says("findPages.end.noPagesTitle");
      await picture("no-pages");
      await button(page, say("findPages.change")).click();
      const field = main(page).getByRole("textbox", { name: say("findJobs.ask") });
      assert.equal(await field.inputValue(), "Map makers");
      await field.fill("Map makers\nLeeds");
      await picture("change-words");
      await button(page, say("findPages.again")).click();
      await says("findPages.end.limit");
      await shown(main(page).getByRole("heading", { name: "Map makers, Leeds" }));
      await picture("limit");
      await button(page, say("findPages.again")).click();
      await button(page, say("findJobs.look.stop")).click();
      await says("findPages.end.stopped");
      await picture("stopped");
      await button(page, say("findJobs.siteOpen")).click();
      await says("findJobs.state.newTitle");
      const address = page.getByRole("textbox", { name: say("browser.address") });
      assert.ok(await address.evaluate((input) => input === document.activeElement));
      await page.evaluate(() => window.applycalm.changeSettings({ cliModel: "grok/sample" }));
      await page.goto("applycalm://app/index.html#find");
      // The setting changed from outside the app's own controls, which it reads as it opens.
      await page.reload();
      await shown(main(page).getByText(say("findPages.note.cannot", { name: "Grok Build" })));
      await picture("cannot-start");
      await main(page)
        .getByRole("link", { name: /Map makers, Leeds/u })
        .click();
      await button(page, say("findPages.again")).click();
      await says("findPages.end.noSearch");
      await shown(main(page).locator("[data-part=agent-picker]"));
      await picture("cannot");
      // Nothing ran for it.
      assert.equal(toldTasks(userData).length, 3);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a page the person leaves while it opens is not read, and Stop ends one",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-pages-left");
    // This page never ends loading, so what the person does meets it on its way.
    const slow = { address: at("slow"), title: "Slow board", why: "" };
    scriptTurns(userData, [
      { calls: [], finds: [[slow.address]], says: `I found one: ${JSON.stringify([slow])}` },
      listedTurn([], []),
    ]);
    const settings = { language: "en", appearance: "light" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    const { page } = app;
    const look = pageRow(page, slow.title).getByRole("button", {
      name: say("findPages.lookAt", { title: `\u2068${slow.title}\u2069` }),
    });
    const unread = async () => {
      await shown(look.and(page.locator(":enabled")), { timeout: STEP_MS });
      await shown(pageRow(page, slow.title).getByText(say("findPages.unread")));
      assert.equal(await listCard(page).count(), 0);
      assert.equal(toldTasks(userData).length, 1);
    };
    try {
      await setPageSize(page, { width: 1280, height: 760 });
      await page.goto("applycalm://app/index.html#find");
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Gardeners");
      await button(page, say("findJobs.next")).click();
      await shown(look, { timeout: STEP_MS });
      await look.click();
      // Its address stands in the bar once it opens, long before it could end loading.
      await shown(page.locator(`[data-part=browser] input[value="${slow.address}"]`), {
        timeout: STEP_MS,
      });
      // A list the person goes to on the same site is theirs, and no listed page.
      await opens(page, say, at("jobs-en"));
      await unread();
      await look.click();
      await shown(look.and(page.locator(":disabled")));
      await page.evaluate(() => window.applycalm.stopLook("1"));
      await unread();
    } finally {
      await app.close();
    }
  },
);

after(() => {
  neverInFront();
});
