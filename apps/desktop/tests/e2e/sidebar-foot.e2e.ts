// The foot of the sidebar at its narrowest, where the person's name and a notice share one line,
// and the field that renames a row (DESIGN.md, Undo). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { boxOf, dock, drag, edge, middle, out, wide } from "./frame-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/sidebar-foot");
mkdirSync(shots, { recursive: true });
const NARROWEST = 208;
const PERSON = {
  en: { fullName: "Maria Lindqvist", first: "Maria" },
  ar: { fullName: "خديجة الأنصاري", first: "خديجة" },
} as const;

async function seed(folder: string): Promise<void> {
  mkdirSync(join(folder, "workspace"));
  const add = Effect.forEach(["Seed Librarian", "Map Editor"], (roleTitle) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle,
      location: null,
      sourceUrl: `http://127.0.0.1:1/${encodeURIComponent(roleTitle)}`,
      status: "in_progress",
    }),
  );
  const store = storageLayer(join(folder, "workspace"));
  await Effect.runPromise(Effect.provide(add, store));
}

async function choose(page: Page, role: string, label: string): Promise<void> {
  const link = dock(page).getByRole("link", { name: new RegExp(role, "u") });
  await link.click({ button: "right" });
  await page.getByRole("dialog").getByRole("option", { name: label, exact: true }).click();
}

/** Where the drawn words of `part` are, down the page and along their line. */
const wordsOf = (part: Locator) =>
  part.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { top, bottom, left: from, right: to } = range.getBoundingClientRect();
    return { middle: (top + bottom) / 2, from, to };
  });

/** The notice stands on the name's line, ends where the rows end and leaves the name whole. */
async function sharesTheLine(page: Page, say: Say, shot: string): Promise<void> {
  await choose(page, "Seed Librarian", say("record.settle"));
  const undo = dock(page).locator("[data-part=undo] button");
  await shown(undo);
  await page.screenshot({ path: join(shots, `undo-${shot}.png`) });
  const name = dock(page).locator("[data-part=person] .truncate");
  const [words, person] = [await wordsOf(undo), await wordsOf(name)];
  assert.ok(Math.abs(words.middle - person.middle) <= 1, "the notice is off the name's line");
  const holder = await boxOf(dock(page));
  const rtl = person.from > words.from;
  const gap = rtl ? words.from - holder.x : holder.x + holder.w - words.to;
  assert.ok(gap >= 15 && gap <= 18, `the notice ends ${gap} px from the edge, not 16`);
  const cut = await name.evaluate((one) => one.scrollWidth > one.clientWidth);
  assert.equal(cut, false, "the name is cut");
}

/** A copy that failed says so as an error, not as the note of one that worked. */
async function saysFailure(page: Page, say: Say, folder: string): Promise<void> {
  writeFileSync(join(folder, "no-clipboard"), "");
  await choose(page, "Map Editor", say("commands.copyId"));
  const said = dock(page).locator("[data-part=said]");
  await shown(said.getByText(say("commands.idNotCopied")));
  await shown(said.locator("svg"));
}

/** In a narrow window the sidebar lies over the panes, and its own field takes the keyboard. */
async function renamesOver(page: Page, say: Say): Promise<void> {
  await setPageSize(page, { width: 960, height: 700 });
  await page.locator("[data-part=sidebar-button]").click();
  const over = page.locator("[data-overlay]");
  await over.getByRole("link", { name: /Map Editor/u }).click({ button: "right" });
  await page.getByRole("option", { name: say("commands.rename"), exact: true }).click();
  await shown(over.locator("[data-part=name-field]:focus"));
}

/** The field is as high as a line of its words, so no letter loses its dots. */
async function keepsLetters(page: Page, say: Say, shot: string): Promise<void> {
  await dock(page)
    .getByRole("link", { name: /Map Editor/u })
    .click({ button: "right" });
  await shown(page.getByRole("option", { name: say("commands.rename"), exact: true }));
  await page.screenshot({ path: join(shots, `menu-${shot}.png`) });
  await page.getByRole("option", { name: say("commands.rename"), exact: true }).click();
  const field = dock(page).locator("[data-part=name-field]");
  await shown(field);
  const [room, line] = await field.evaluate((one) => [
    one.clientHeight,
    Number.parseFloat(getComputedStyle(one).lineHeight),
  ]);
  assert.ok(room !== undefined && line !== undefined && room >= Math.floor(line));
  await page.keyboard.press("Escape");
}

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(`a narrow sidebar's foot holds a name and a notice in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`sidebar-foot-${language}`);
    await seed(folder);
    const say = messagesOf(language);
    const { page, close } = await startApp(folder, { language, appearance });
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      const { fullName, first } = PERSON[language];
      await page.evaluate(
        async (name) =>
          window.applycalm.saveContact({
            mark: (await window.applycalm.getProfile()).marks.contact,
            name,
            email: "",
            headline: "",
            phone: "",
            place: "",
            notice: "",
            links: [],
            rightToWork: [],
            languages: [],
          }),
        fullName,
      );
      await page.reload();
      await shown(dock(page).locator("[data-part=person]").getByText(first));
      await drag(page, await middle(edge(page)), out(language, -80));
      await wide(page, "sidebar-dock", NARROWEST);
      await keepsLetters(page, say, `${language}-${appearance}`);
      await sharesTheLine(page, say, `${language}-${appearance}`);
      await saysFailure(page, say, folder);
      await renamesOver(page, say);
    } finally {
      await close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
