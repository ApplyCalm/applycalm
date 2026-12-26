// Files dropped on an application's row in the sidebar (docs/t3/sidebar-navigation.md), through the
// real app with the scripted stand-in for the agent, in English and in Arabic: the row shows a mark
// while files are held over it, the drop opens that application, and its message box takes the
// files as it takes a drop on itself. It keeps pictures in apps/desktop/dist/e2e/sidebar-drop.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { appWith, attachmentShot, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, runsShown, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, held, holds, png, refusal, type Sent } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "sidebar-drop",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TURNS = [
  IMPORT_TURN,
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  { calls: firstTurnCalls(FORM) },
];

const workingOn = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.workingOn") });
const rowOf = (page: Page, say: Say, id: string) =>
  workingOn(page, say).locator(`a[href$="workspace/${id}"]`);
const marked = (page: Page) => page.locator("a[data-over]");
const atApplication = (page: Page, id: string) =>
  shownWhen(page, ({ want }) => location.hash.endsWith(`workspace/${want}`), { want: id });

/** Drags `sent` over `row` from the desktop, as the person does, and drops it there if `drops`. */
const dragOn = (row: Locator, sent: Sent | string, drops: boolean): Promise<void> =>
  row.evaluate(
    (link, { carried, dropped }) => {
      const data = new DataTransfer();
      if (typeof carried === "string") data.setData("text/plain", carried);
      else {
        const { name, type, bytes } = carried;
        data.items.add(new File([new Uint8Array(bytes)], name, { type }));
      }
      const dragged = (type: string) =>
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data });
      link.dispatchEvent(dragged("dragenter"));
      link.dispatchEvent(dragged("dragover"));
      if (dropped) link.dispatchEvent(dragged("drop"));
    },
    { carried: sent, dropped: drops },
  );

/** Takes the files of `sent` off `row` to outside the window, as a drag that leaves does. */
const leave = (row: Locator, sent: Sent): Promise<void> =>
  row.evaluate((link, { name, type, bytes }) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], name, { type }));
    link.dispatchEvent(
      new DragEvent("dragleave", { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  }, sent);

/** The ring around `row`, which the open application's row and the marked row each draw. */
const ringOf = (row: Locator): Promise<string> =>
  row.evaluate((link) => getComputedStyle(link).boxShadow);

/** Starts application A to its fit card, where its box takes pictures, then B to its site card. */
async function twoApplications(page: Page, say: Say) {
  await importCvs(page);
  await send(page, say, LINK);
  const card = await siteCard(page, say, FORM);
  await card.getByRole("button", { name: say("site.confirm") }).click();
  await fitCard(page, say);
  const first = shownId(page);
  await workingOn(page, say)
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await atApplication(page, "new");
  await send(page, say, LINK);
  await siteCard(page, say, FORM);
  const second = shownId(page);
  assert.notEqual(first, second);
  return { first, second };
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, files dropped on an application's row open it with them in its box`,
    LIMIT,
    async () => {
      const app = await appWith(`sidebar-drop-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        const { first, second } = await twoApplications(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        // A drag of text marks no row, as T3 Code's rows take only files.
        await dragOn(rowOf(page, say, first), "Some words", false);
        await drawn(page);
        assert.equal(await marked(page).count(), 0);
        await dragOn(rowOf(page, say, first), png("held.png", form), false);
        await shown(marked(page), { timeout: STEP_MS });
        assert.equal(
          await marked(page).getAttribute("href"),
          await rowOf(page, say, first).getAttribute("href"),
        );
        await page.screenshot({ path: join(shots, `${language}-held.png`) });
        await dragOn(rowOf(page, say, first), png("dropped.png", form), true);
        await atApplication(page, first);
        await holds(page, say, 1);
        assert.deepEqual(await held(page, say), ["dropped.png"]);
        await shown(marked(page), { state: "hidden" });
        // The open application's row takes a drop too, and its mark shows over its own ring.
        const open = rowOf(page, say, first);
        const ring = await ringOf(open);
        await dragOn(open, png("again.png", form), false);
        await shown(marked(page), { timeout: STEP_MS });
        assert.notEqual(await ringOf(open), ring);
        await page.screenshot({ path: join(shots, `${language}-held-open.png`) });
        // Files taken off the row, or dropped on the page already open, leave no mark.
        await leave(open, png("again.png", form));
        await shown(marked(page), { state: "hidden" });
        await dragOn(open, png("again.png", form), true);
        await holds(page, say, 2);
        assert.deepEqual(await held(page, say), ["dropped.png", "again.png"]);
        await shown(marked(page), { state: "hidden" });
        // An application whose site is not yet confirmed says so, as a drop on its box does.
        await open.hover();
        const more = open.locator("..").getByRole("button");
        await shown(more);
        await dragOn(more, png("menu.png", form), false);
        assert.equal(await marked(page).count(), 1);
        await leave(more, png("menu.png", form));
        await dragOn(rowOf(page, say, second), png("early.png", form), true);
        await atApplication(page, second);
        await refusal(page, say("composer.refused.early"));
        assert.deepEqual(await held(page, say), []);
        await page.screenshot({ path: join(shots, `${language}-early.png`) });
        // In a narrow window the list lies over the page, and a drop closes it as a click does.
        await setPageSize(page, { width: 960, height: 640 });
        await page.locator("[data-part=sidebar-button]").click();
        await shown(page.locator("[data-overlay]"));
        await dragOn(rowOf(page, say, second), png("narrow.png", form), true);
        await shown(page.locator("[data-overlay]"), { state: "hidden" });
        await refusal(page, say("composer.refused.early"));
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    const name = `retry-${language}-${appearance}`;
    void test(`a failed workspace read keeps a drop for retry in ${name}`, LIMIT, async () => {
      const app = await appWith(name, language, TURNS, appearance);
      const { page } = app;
      const say = messagesOf(language);
      try {
        const { first, second } = await twoApplications(page, say);
        const picture = await drawnPng(page, "Availability");
        const before = await page.evaluate((id) => window.applycalm.getJob(id), first);
        const pictures = join(app.userData, "workspace", "attachments");
        mkdirSync(pictures, { recursive: true });
        const blocked = join(pictures, first);
        writeFileSync(blocked, "", { flag: "wx" });
        const pane = page.locator("[data-part=agent]");
        const retry = pane.getByRole("button", { name: say("workspace.reload") });
        const pending = pane.getByText(say("workspace.pendingDrop"), { exact: true });
        if (appearance === "dark") {
          await dragOn(rowOf(page, say, first), png("left-behind.png", picture), true);
          await shown(pending);
          await rowOf(page, say, second).click();
          await siteCard(page, say, FORM);
          assert.deepEqual(await held(page, say), []);
          await rowOf(page, say, first).click();
          await shown(retry);
          assert.equal(await pending.count(), 0);
        }
        await dragOn(rowOf(page, say, first), png("availability.png", picture), true);
        await atApplication(page, first);
        await shown(retry, { timeout: STEP_MS });
        await shown(pane.getByRole("alert").filter({ hasText: say("workspace.readFailed") }));
        await shown(pending);
        await attachmentShot(page, join(shots, `${name}.png`));
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await retry.press("Enter");
        await failed;
        await shown(retry.and(pane.locator('[aria-busy="false"]')));
        assert.equal(await retry.isEnabled(), true);
        await shown(pending);
        assert.deepEqual(await held(page, say), []);
        unlinkSync(blocked);
        await retry.press("Enter");
        await fitCard(page, say);
        await holds(page, say, 1);
        assert.deepEqual(await held(page, say), ["availability.png"]);
        assert.deepEqual(
          (await runsShown(page)).map((run) => run.id),
          before.runs.map((run) => run.id),
        );
        assert.equal(await retry.count(), 0);
        await attachmentShot(page, join(shots, `${name}-recovered.png`));
        const composer = pane.getByRole("textbox", { name: say("composer.label") });
        assert.equal(await composer.evaluate((box) => box === document.activeElement), true);
        await rowOf(page, say, second).click();
        await atApplication(page, second);
        await siteCard(page, say, FORM);
        assert.deepEqual(await held(page, say), []);
      } finally {
        await app.close();
      }
    });
  }
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a second click on Reload application misses the reopened job’s controls in ${language}`,
    LIMIT,
    async () => {
      const app = await appWith(`retry-site-${language}`, language, TURNS);
      const { page } = app;
      const say = messagesOf(language);
      try {
        const { first, second } = await twoApplications(page, say);
        await rowOf(page, say, first).click();
        await fitCard(page, say);
        const pictures = join(app.userData, "workspace", "attachments");
        mkdirSync(pictures, { recursive: true });
        const blocked = join(pictures, second);
        writeFileSync(blocked, "", { flag: "wx" });
        await rowOf(page, say, second).click();
        const pane = page.locator("[data-part=agent]");
        const retry = pane.getByRole("button", { name: say("workspace.reload") });
        await shown(retry);
        await setPageSize(page, { width: 960, height: 640 });
        await drawn(page);
        // The title gives the button room in a narrow window, so its words show in full on hover.
        const title = pane.getByRole("heading", { name: say("frame.workspace") });
        assert.equal(await title.getAttribute("title"), say("frame.workspace"));
        const place = await retry.boundingBox();
        assert.ok(place);
        unlinkSync(blocked);
        await retry.click();
        const card = await siteCard(page, say, FORM);
        await shown(card.getByRole("button", { name: say("site.confirm") }));
        // Check the whole button, since the second press can land anywhere inside it.
        const underneath = await pane.getByRole("button").evaluateAll(
          (buttons, area) =>
            buttons
              .filter((button) => {
                const box = button.getBoundingClientRect();
                return (
                  box.x < area.x + area.width &&
                  box.right > area.x &&
                  box.y < area.y + area.height &&
                  box.bottom > area.y
                );
              })
              .map((button) => button.textContent),
          place,
        );
        assert.deepEqual(underneath, []);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
