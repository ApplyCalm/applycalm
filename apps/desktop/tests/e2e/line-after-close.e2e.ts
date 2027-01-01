// An application that waits because every set of tabs holds a page the person used starts by itself
// once one is free: by the X of the opened tab, by that of the first one, by an archive and by a
// delete. An archive that is undone gives the page back with what was typed, wherever the person was.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts line-after-close
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { UNDO_MS } from "../../src/main/undo-pages.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar } from "./fill-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { FEW_PAGES } from "./line-steps.ts";
import { messagesOf } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = `${forms.pageUrl("person-sends")}#script=/sent/json`;
const NAME = "Rana Example";
/** One for each set of tabs the app keeps on a computer of FEW_PAGES, and one for a turn at work. */
const SETS = [1, 2, 3, 4, 5, 6];
const say = messagesOf("en");

async function started(name: string) {
  const folder = freshFolder(`line-after-close-${name}`);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
  return startApp(folder, { language: "en", appearance: "light" }, FEW_PAGES);
}

const goesTo = (page: Page, hash: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, hash);
const tabs = (page: Page) =>
  page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
const pagesAt = ({ page }: RunningApp, address: string) =>
  (page.context().browser()?.contexts() ?? [])
    .flatMap((context) => context.pages())
    .filter((one) => one.url() === address);

const linkOf = (nth: number) => `${LINK}?job=${nth}`;

/** Sends the `nth` link as a new application. */
async function begins({ page }: RunningApp, nth: number) {
  await goesTo(page, "#workspace");
  await send(page, say, linkOf(nth));
}

/** Opens the form from the site card of the application on show, and types a name there. */
async function typesOnForm(app: RunningApp) {
  const { page } = app;
  const card = await siteCard(page, say, FORM);
  // Each application's form has the same address, so the new page is the one not there before.
  const before = new Set(pagesAt(app, FORM));
  await card.getByRole("button", { name: say("site.open"), exact: true }).click();
  await shown(tabs(page).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
  const form = await until("opened form", () => pagesAt(app, FORM).find((one) => !before.has(one)));
  const field = form.getByRole("textbox", { name: "Full name" });
  await field.click();
  await field.pressSequentially(NAME);
  return shownId(page);
}

/** Waits until the agent asked about the site of `application`, whose turn had come by then. */
const asked = ({ page }: RunningApp, application: string) =>
  until(`turn of application ${application}`, async () => {
    const { runs } = await page.evaluate((id) => window.applycalm.getJob(id), application);
    const site = runs.some(({ events }) => events.some(({ kind }) => kind === "site"));
    return site ? true : undefined;
  });

/** Presses the X of the tab at `index`, and says yes as a page the person used asks first. */
async function closes({ page }: RunningApp, index: number) {
  await tabs(page)
    .nth(index)
    .getByRole("button", { name: say("browser.closeTab") })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("browser.closeYes"), exact: true })
    .click({ timeout: STEP_MS });
}

const archives = ({ page }: RunningApp, id: string) =>
  page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "archived" }),
    id,
  );

/** Sends the `nth` link, which waits in the line, and gives its application. */
async function waits(app: RunningApp, nth: number) {
  await begins(app, nth);
  await shown(app.page.locator("[data-part=waits-in-line]"), { timeout: STEP_MS });
  return shownId(app.page);
}

void test(
  "the next in the line starts by itself after an X, an archive or a delete",
  LIMIT,
  async () => {
    const app = await started("ways");
    const { page } = app;
    try {
      const held: string[] = [];
      for (const nth of SETS) {
        await begins(app, nth);
        held.push(await typesOnForm(app));
      }
      const shows = async (id: string | undefined) => {
        await goesTo(page, `#workspace/${id}`);
        await shown(tabs(page).first(), { timeout: STEP_MS });
      };
      /** `frees` a set of tabs beside which the `nth` waits, and has that one hold its own. */
      const next = async (nth: number, frees: () => Promise<unknown>) => {
        const waiting = await waits(app, nth);
        await frees();
        await asked(app, waiting);
        await goesTo(page, `#workspace/${waiting}`);
      };
      await next(7, async () => {
        await shows(held[0]);
        await closes(app, 1);
      });
      // The first tab alone holds this one's, as the person typed nothing on the opened page.
      const job = await until("page of the job", () => pagesAt(app, linkOf(7))[0]);
      await job.getByRole("heading").first().click();
      const seventh = shownId(page);
      await next(8, async () => {
        await shows(seventh);
        await closes(app, 0);
      });
      await typesOnForm(app);
      const before = pagesAt(app, FORM).length;
      await next(9, () => archives(app, held[1] ?? ""));
      // Undo can bring back what was typed on its page, so the next one got a set more.
      assert.equal(pagesAt(app, FORM).length, before);
      await typesOnForm(app);
      await next(10, () =>
        page.evaluate((id) => window.applycalm.deleteApplication(id), held[2] ?? ""),
      );
    } finally {
      await app.close();
    }
  },
);

void test("the page of an archived application closes once its Undo is over", LIMIT, async () => {
  const app = await started("over");
  const { page } = app;
  try {
    await begins(app, 1);
    const id = await typesOnForm(app);
    await goesTo(page, "#workspace");
    await archives(app, id);
    const [form] = pagesAt(app, FORM);
    assert.ok(form, "Undo can still bring it back");
    await form.waitForEvent("close", { timeout: UNDO_MS + STEP_MS });
    assert.equal(pagesAt(app, FORM).length, 0);
  } finally {
    await app.close();
  }
});

void test(
  "the page of an archived application is there again after Undo, wherever the person went",
  LIMIT,
  async () => {
    const app = await started("undo");
    const { page } = app;
    try {
      await begins(app, 1);
      const id = await typesOnForm(app);
      await archives(app, id);
      await goesTo(page, "#workspace");
      await shown(browserBar(page).getByText(say("browser.noPage")), { timeout: STEP_MS });
      assert.equal(await page.evaluate((one) => window.applycalm.undoArchive(one), id), true);
      const typed = async () => {
        await goesTo(page, `#workspace/${id}`);
        await shown(tabs(page).nth(1), { timeout: STEP_MS });
        const [form] = pagesAt(app, FORM);
        return form?.getByRole("textbox", { name: "Full name" }).inputValue();
      };
      assert.equal(await typed(), NAME);
      // Archived again, it keeps its tabs from the next one, as there is room for others.
      await begins(app, 2);
      const second = await until("next application", () => shownId(page) || undefined);
      await archives(app, id);
      await begins(app, 3);
      await asked(
        app,
        await until("the one after", () =>
          shownId(page) === second ? undefined : shownId(page) || undefined,
        ),
      );
      assert.equal(await page.evaluate((one) => window.applycalm.undoArchive(one), id), true);
      assert.equal(await typed(), NAME);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
