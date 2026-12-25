// What the row over the browser and the chips say while a person points: which field, whether the
// message names it, and that a button was not pressed. In a pane as narrow as it gets, with a long
// question, with fields that read the same, and with as many chips as a message holds. In English
// and Arabic, light and dark, on a made-up form. Pictures go to dist/e2e/point-row.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts point-row
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { FIELDS_MOST } from "../../../../packages/core/src/message-fields.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, startApp, STEP_MS, watchFront } from "./app.ts";
import { browserBar, handoff, read, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { agentEdge, boxOf, drag, middle, wide } from "./frame-steps.ts";
import { connected } from "./helper-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { gone, side, sideButton } from "./side-chat-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("point-row");
const shots = join(import.meta.dirname, "../../dist/e2e/point-row");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** The narrowest the browser's pane gets beside the agent's. */
const NARROW = 480;

const pointButton = (page: Page) => page.locator("[data-part=point]");
const pointBar = (page: Page) => page.locator("[data-part=point-bar]");
const nameNow = (page: Page) => page.locator("[data-part=point-name]");
const chips = (page: Page) => page.locator("[data-part=pointed-fields]");
const inBar = (page: Page, name: string) =>
  pointBar(page).getByRole("button", { name, exact: true });

/** Goes to the next field and adds it, with the row's own buttons. */
async function addNext(page: Page, say: Say, count: number): Promise<void> {
  await inBar(page, say("point.next")).click();
  const add = pointBar(page).locator('[aria-disabled="false"]');
  await shown(add);
  await add.click();
  await shown(chips(page).getByRole("listitem").nth(count));
}

const inView = (item: Locator) =>
  item.evaluate((chip) => {
    const [box, list] = [chip.getBoundingClientRect(), chip.parentElement?.getBoundingClientRect()];
    return list !== undefined && box.top >= list.top - 1 && box.bottom <= list.bottom + 1;
  });

/**
 * A side chat stands over the message the fields join, so it closes as the pointing begins, and
 * when one opened meanwhile as a field is picked.
 */
async function checkSideChat(page: Page, say: Say): Promise<void> {
  await sideButton(page).click();
  await shown(side(page));
  await pointButton(page).click();
  await shown(side(page), gone);
  await shown(pointBar(page).getByText(say("point.hint"), { exact: true }));
  await sideButton(page).click();
  await shown(side(page));
  await addNext(page, say, 0);
  await shown(side(page), gone);
  await inBar(page, say("point.done")).click();
  await shownWhen(page, () => document.activeElement?.id === "composer");
  await chips(page).getByRole("listitem").first().getByRole("button").click();
  await shown(chips(page).getByRole("listitem").first(), { state: "detached" });
}

/** How wide the row's text and the field's name in it are drawn. */
const widthsOf = (page: Page) =>
  nameNow(page).evaluate((row) => {
    const box = row.getBoundingClientRect();
    return { row: box.width, name: row.firstElementChild?.getBoundingClientRect().width ?? 0 };
  });

/** The bar keeps the order of its buttons, and the row's way out ends where the bar's menu does. */
async function checkEdges(page: Page, say: Say, rtl: boolean): Promise<void> {
  const [save, point, more, done] = await Promise.all(
    [
      browserBar(page).getByRole("button", { name: say("browser.saveJob") }),
      pointButton(page),
      browserBar(page).getByRole("combobox", { name: say("browser.more"), exact: true }),
      inBar(page, say("point.done")),
    ].map(boxOf),
  );
  assert.ok(save && point && more && done);
  const along = [save.x, point.x, more.x].map((x) => (rtl ? -x : x));
  assert.deepEqual(
    along,
    along.toSorted((one, other) => one - other),
  );
  const ends = [more, done].map(({ x, w }) => Math.round(rtl ? x : x + w));
  assert.equal(ends[0], ends[1], "the row ends in line with the bar over it");
}

/** The long question at the narrowest pane: its start is there to read, and what is said of it. */
async function checkNarrow(page: Page, say: Say, rtl: boolean): Promise<void> {
  await setPageSize(page, { width: 960, height: 640 });
  await shownWhen(page, () => innerWidth === 960);
  await drag(page, await middle(agentEdge(page)), rtl ? -400 : 400);
  await wide(page, "browser", NARROW);
  await inBar(page, say("point.next")).click();
  await inBar(page, say("point.next")).click();
  await shown(nameNow(page).getByText("Tell us about a time"));
  const { row, name } = await widthsOf(page);
  assert.ok(name > row / 2, `the name has ${name} of the row's ${row} px`);
}

/** Adds as many fields as a message holds. The last is in sight, and one more adds nothing. */
async function checkMany(page: Page, say: Say): Promise<void> {
  const items = chips(page).getByRole("listitem");
  const add = pointBar(page).locator('[aria-disabled="false"]');
  await add.click();
  await shown(items.first());
  // The same field again, once its chip is gone, is one the message does not name.
  // The long question leaves its words no room, so a check stands for them too.
  await shown(nameNow(page).getByText(say("point.added"), { exact: true }), { state: "attached" });
  await shown(pointBar(page).locator('[aria-disabled="true"] .lucide-check'));
  await items.first().getByRole("button").click();
  await shown(items.first(), { state: "detached" });
  await shown(nameNow(page).getByText(say("point.kind.text"), { exact: true }), {
    state: "attached",
  });
  await add.click();
  await shown(items.first());
  for (let count = 1; count < FIELDS_MOST; count += 1) await addNext(page, say, count);
  assert.ok(await inView(items.last()), "the chip added last is in sight");
  await inBar(page, say("point.next")).click();
  await shown(nameNow(page).getByText(say("point.most", { max: String(FIELDS_MOST) })));
  assert.equal(await add.count(), 0);
  assert.equal(await items.count(), FIELDS_MOST);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
] as const) {
  const say = messagesOf(language);
  const [at, rtl] = [`${language}-${appearance}`, language === "ar"];
  void test(
    `the row and the chips tell each field apart in a narrow pane (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const fill = { calls: [read, handoff("ready_to_submit", "I filled the form. Read it.")] };
      const turns = turnsIn(language, FORM, [fill]);
      const app = await appWith(`point-row-${at}`, language, turns, appearance);
      const { page } = app;
      const shot = (of: Page, name: string) => attachmentShot(of, join(shots, `${at}-${name}.png`));
      try {
        await toFill(page, say, FORM, "handoff");
        await untilEnded(page, "ended");
        await checkSideChat(page, say);
        await pointButton(page).click();
        assert.equal(await pointButton(page).getAttribute("title"), say("point.stop"));
        await shown(pointBar(page).getByText(say("point.hint"), { exact: true }));
        await checkEdges(page, say, rtl);
        await shot(page, "before");
        await checkNarrow(page, say, rtl);
        await shot(page, "narrow");
        await shot(tabPage(app, FORM), "page");
        await checkMany(page, say);
        await shot(page, "many");
        // The chips of one name tell their headings, and those alike in all else their places.
        const texts = await chips(page).getByRole("listitem").allInnerTexts();
        assert.equal(new Set(texts).size, FIELDS_MOST, texts.join("\n"));
        await inBar(page, say("point.done")).click();
        await shown(pointBar(page), { state: "detached" });
        assert.equal(await pointButton(page).getAttribute("title"), say("point.tell"));
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("the row says when the page is not the application's to read yet", LIMIT, async () => {
  const say = messagesOf("en");
  const first = await appWith("point-row-early", "en", [IMPORT_TURN, { calls: [] }]);
  let id = "";
  try {
    await importCvs(first.page);
    await send(first.page, say, FORM);
    await untilEnded(first.page, "ended");
    id = shownId(first.page);
  } finally {
    await first.close();
  }
  // Since the app started again no turn of the application had a tab, so the page the person opens
  // there is theirs alone.
  const app = await startApp(first.userData, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await shown(page.locator("[data-part=sidebar]"));
    await page.evaluate((application) => {
      location.hash = `#workspace/${application}`;
    }, id);
    const field = page.getByRole("textbox", { name: say("browser.address") });
    await field.fill(FORM);
    await field.press("Enter");
    await shown(browserBar(page).getByText("Apply to Orchard Bakery").first(), {
      timeout: STEP_MS,
    });
    await pointButton(page).click();
    await shown(page.getByText(say("point.notYet"), { exact: true }));
    assert.equal(await pointButton(page).getAttribute("aria-pressed"), "false");
    await attachmentShot(page, join(shots, "en-light-trouble.png"));
    // The page is the person's all the while: a press reaches it.
    const tab = tabPage(app, FORM);
    await tab.locator("#city").click();
    assert.equal(await tab.evaluate(() => document.activeElement?.id), "city");
  } finally {
    await app.close();
  }
});

void test("a message that asks a helper waits until its fields are gone", LIMIT, async () => {
  const say = messagesOf("en");
  const look = { language: "en", appearance: "light" } as const;
  const app = await connected("point-row-helper", look, [{ calls: [] }]);
  const { page } = app;
  try {
    await send(page, say, FORM);
    await untilEnded(page, "ended");
    const field = page.getByRole("textbox", { name: say("browser.address") });
    await field.fill(FORM);
    await field.press("Enter");
    await shown(browserBar(page).getByText("Apply to Orchard Bakery").first(), {
      timeout: STEP_MS,
    });
    await pointButton(page).click();
    await addNext(page, say, 0);
    const box = page.locator("#composer");
    await box.pressSequentially("What does this ask? @grok-two");
    await page.getByRole("option").filter({ hasText: "grok-two" }).click();
    await shown(page.locator("[data-part=asked-model]").getByText("grok-two"));
    const ask = page.getByTitle(say("composer.off.askFields"), { exact: true });
    await shown(ask);
    assert.equal(await ask.isEnabled(), false);
    await box.press("Enter");
    // The field and the words stay for the person to send to the agent, or to part.
    assert.equal(await box.inputValue(), "What does this ask? ");
    await chips(page).getByRole("listitem").getByRole("button").click();
    const goes = page.getByRole("button", { name: say("composer.ask"), exact: true });
    await shown(goes);
    assert.equal(await goes.isEnabled(), true);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
