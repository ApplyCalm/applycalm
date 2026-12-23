// Changing a saved CV on its form, and the PDF an application makes of it (PRD, Screens; DESIGN.md,
// The CVs page). The scripted Codex imports the CVs, proposes Support and tailors one line.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  importCvs,
  importTurn,
  LUMEN,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { applicationFolder, assertInOrder, readBack } from "./read-back.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The form and the changed CV, kept in apps/desktop/dist/e2e/cv-edit.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "cv-edit");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
/** What the person writes on the form, and the line the tailoring turn rewrites, in each language. */
const WRITTEN = {
  en: {
    name: "Map support",
    title: "Support engineer for maps",
    summary: "Answers the couriers who read the maps.",
    line: "Built the renderer that couriers read in 12 cities.",
    study: "Geography",
    school: "Leeds College",
    tiles: "Tile server",
    drew: "Drew the tiles of 12 cities.",
  },
  ar: {
    name: "دعم الخرائط",
    title: "مهندسة دعم للخرائط",
    summary: "تجيب السعاة الذين يقرؤون الخرائط.",
    line: "بنيت المحرك الذي يقرؤه السعاة في 12 مدينة.",
    study: "الجغرافيا",
    school: "كلية ليدز",
    tiles: "خادم المربعات",
    drew: "رسمت مربعات 12 مدينة.",
  },
};

const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: {
          patches: [
            {
              kind: "rewrite_bullet",
              entry: 1,
              bullet: 0,
              text: WRITTEN[language].line,
              cites: [1],
            },
          ],
        },
      },
    ],
  },
  { calls: [] },
];

/** Adds a study and an entry with a skill of its own under the imported job. */
const addToProfile = (page: Page, language: "en" | "ar") =>
  page.evaluate(async ({ study, school, tiles, drew }) => {
    await window.applycalm.saveStudy({
      studyId: null,
      what: study,
      where: school,
      from: null,
      to: "2015",
    });
    await window.applycalm.saveEntry({
      jobId: "1",
      entryId: null,
      name: tiles,
      text: drew,
      skills: ["Rust"],
      useInCvs: true,
    });
  }, WRITTEN[language]);

/** Opens the form of Support, the second CV, from the CVs page. */
async function openForm(page: Page, say: Say, name: string) {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await page.locator('[data-part=list] a[href="#cv/2"]').click();
  await page
    .getByRole("link", { name: say("cvs.editNamed", { name: isolated(name) }) })
    .click({ timeout: STEP_MS });
  await shown(page.getByRole("button", { name: say("cvs.save") }), { timeout: STEP_MS });
}

const listOf = (page: Page, say: Say, key: "cvs.entries" | "cvs.skills") =>
  page.getByRole("list", { name: say(key) });
const namesIn = (page: Page, say: Say, key: "cvs.entries" | "cvs.skills") =>
  listOf(page, say, key).locator("[data-row-name]").allTextContents();

/** Picks an entry of My profile for the CV, by its name. */
async function addEntry(page: Page, name: string) {
  await page.locator("[data-part=cv-entry]").click();
  await page.getByRole("option", { name }).click();
}

const formShot = (page: Page, name: string) => attachmentShot(page, join(shots, `${name}.png`));

/** Takes the filled form from its top and from its foot. */
async function formShots(page: Page, say: Say, language: "en" | "ar") {
  const [top, foot] = [page.getByLabel(say("cvs.name"), { exact: true }), saveOf(page, say)];
  // Its first field at the end of the view, so the form scrolls no further than its own top.
  await top.evaluate((field) => field.scrollIntoView({ block: "end" }));
  await formShot(page, `form-top-${language}`);
  await foot.scrollIntoViewIfNeeded();
  await formShot(page, `form-foot-${language}`);
}

const saveOf = (page: Page, say: Say) => page.getByRole("button", { name: say("cvs.save") });

async function writeTexts(page: Page, say: Say, language: "en" | "ar") {
  const { name, title, summary } = WRITTEN[language];
  await page.getByLabel(say("cvs.name"), { exact: true }).fill(name);
  await page.getByLabel(say("cvs.title"), { exact: true }).fill(title);
  await page.getByLabel(say("cvs.summary"), { exact: true }).fill(summary);
}

const near = (one: number, other: number) => Math.abs(one - other) <= 4;

/** Drags the last skill to the top, and checks its picture stays where the pointer took hold. */
async function dragLastSkillFirst(page: Page, say: Say) {
  await page.evaluate(() => {
    const calls: {
      setDragImage: (this: DataTransfer, row: Element, x: number, y: number) => void;
    } = DataTransfer.prototype;
    const { setDragImage } = calls;
    calls.setDragImage = function (row, x, y) {
      document.body.dataset["dragged"] = [x, y, row.clientWidth, row.clientHeight].join(" ");
      setDragImage.call(this, row, x, y);
    };
  });
  const rows = listOf(page, say, "cvs.skills").getByRole("listitem");
  const grip = rows.nth(2).locator("[data-grip]");
  const [row, held] = [await rows.nth(2).boundingBox(), await grip.boundingBox()];
  assert.ok(row && held);
  await grip.dragTo(rows.nth(0));
  const told = await page.evaluate(() => document.body.dataset["dragged"] ?? "");
  const [x = 0, y = 0] = told.split(" ").map(Number);
  assert.ok(near(x, held.x + held.width / 2 - row.x), `The picture is held at ${told}`);
  assert.ok(near(y, held.y + held.height / 2 - row.y), `The picture is held at ${told}`);
}

/** Whether the window would take what is dropped on it now. */
const takesDrops = (page: Page) =>
  page.evaluate(() => {
    const over = new DragEvent("dragover", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(over);
    return over.defaultPrevented;
  });

const SUPPORT = { name: "Support", language: "en" };
const savedSupport = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listCvs()).find((cv) => cv.id === "2"));

/** Fills the form: its texts, two more entries, the last one moved up, and the last skill first. */
async function changeCv(page: Page, say: Say, language: "en" | "ar") {
  const { study, tiles } = WRITTEN[language];
  const job = LUMEN[language].title;
  await writeTexts(page, say, language);
  await page.locator("[data-part=cv-entry]").click();
  await shown(page.getByRole("option", { name: tiles }));
  await formShot(page, `entries-${language}`);
  await page.getByRole("option", { name: study }).click();
  await addEntry(page, tiles);
  assert.deepEqual(await namesIn(page, say, "cvs.entries"), [job, study, tiles]);
  const up = page.getByRole("button", { name: say("order.up", { name: isolated(tiles) }) });
  await up.click();
  await up.press("Enter");
  assert.deepEqual(await namesIn(page, say, "cvs.entries"), [tiles, job, study]);
  // At the top it moves no further, and it keeps the keyboard's focus.
  await up.press("Enter");
  assert.deepEqual(await namesIn(page, say, "cvs.entries"), [tiles, job, study]);
  assert.equal(await up.evaluate((button) => button === document.activeElement), true);
  // The skills follow the entries until the person orders them.
  assert.deepEqual(await namesIn(page, say, "cvs.skills"), ["Rust", "TypeScript", "WebGL"]);
  await dragLastSkillFirst(page, say);
  assert.deepEqual(await namesIn(page, say, "cvs.skills"), ["WebGL", "Rust", "TypeScript"]);
}

/** Applies with the CV the fit card proposes, to the point where its file is saved. */
async function applyWithIt(page: Page, say: Say) {
  await page.goto("applycalm://app/index.html#workspace");
  const fit = await toFitCard(page, say, PAGES);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  const approve = page.getByRole("button", { name: say("workspace.approveCv") });
  await approve.click({ timeout: STEP_MS });
  await shown(page.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
}

/** Changes the CV once more: no summary, another language and one entry less. */
async function changeAgain(
  page: Page,
  say: Say,
  { name, tiles }: { readonly name: string; readonly tiles: string },
  other: "en" | "ar",
) {
  await openForm(page, say, name);
  await page.getByLabel(say("cvs.summary"), { exact: true }).fill("");
  await page.locator("[data-part=cv-language]").click();
  const named = new Intl.DisplayNames(other === "en" ? "ar" : "en", { type: "language" }).of(other);
  await page.getByRole("option", { name: named ?? other, exact: true }).click();
  await page.getByRole("button", { name: say("order.remove", { name: isolated(tiles) }) }).click();
  assert.deepEqual(await namesIn(page, say, "cvs.skills"), ["WebGL", "TypeScript"]);
  await page.getByRole("button", { name: say("cvs.save") }).click();
  await shown(page.locator("[data-part=record]"), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a CV changed on its form prints so, and an application keeps the file it has`,
    LIMIT,
    async () => {
      const appearance = language === "en" ? "light" : "dark";
      const app = await appWith(`cv-edit-${language}`, language, turnsIn(language), appearance);
      const say = messagesOf(language);
      const text = WRITTEN[language];
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 768 });
        await importCvs(page);
        await addToProfile(page, language);
        await openForm(page, say, SUPPORT.name);
        await changeCv(page, say, language);
        await formShots(page, say, language);
        await saveOf(page, say).click();
        await shown(page.locator("[data-part=record] h2").getByText(text.name), {
          timeout: STEP_MS,
        });
        await shown(page.locator("[data-sheet] img"), { timeout: STEP_MS });
        await shown(
          page.locator("[data-part=record]").getByText(say("cvs.entriesHint"), { exact: true }),
        );
        await attachmentShot(page, join(shots, `saved-${language}.png`));

        await applyWithIt(page, say);
        const folder = applicationFolder(app.userData);
        // Read back as an application system reads it: the person's words, entries and skills.
        assertInOrder(await readBack(folder, language), [
          "Rana Example",
          text.title,
          text.summary,
          LUMEN[language].title,
          text.line,
          text.drew,
          text.study,
          "WebGL",
          "Rust",
          "TypeScript",
        ]);

        const sent = readFileSync(join(folder, "resume.pdf"));
        const other = language === "en" ? "ar" : "en";
        await changeAgain(page, say, text, other);
        const changed = await savedSupport(page);
        assert.deepEqual(
          [changed?.language, changed?.printable.summary, changed?.printable.skills],
          [other, "", ["WebGL", "TypeScript"]],
        );
        assert.deepEqual(readFileSync(join(folder, "resume.pdf")), sent);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a CV with no name is not saved, and the form says what is missing", LIMIT, async () => {
  const app = await appWith("cv-edit-name", "en", [importTurn("en")]);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await importCvs(page);
    await openForm(page, say, SUPPORT.name);
    await page.getByLabel(say("cvs.name"), { exact: true }).fill(" ");
    await page.getByRole("button", { name: say("cvs.save") }).click();
    await shown(page.getByText(say("form.required"), { exact: true }));
    assert.equal((await savedSupport(page))?.name, SUPPORT.name);
  } finally {
    await app.close();
  }
});

void test(
  "a form that closes in the middle of a drag lets the window refuse drops again",
  LIMIT,
  async () => {
    const app = await appWith("cv-edit-drag", "en", [importTurn("en")]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await openForm(page, say, SUPPORT.name);
      const before = await takesDrops(page);
      await listOf(page, say, "cvs.skills")
        .locator("[data-grip]")
        .first()
        .evaluate((grip) => {
          const dataTransfer = new DataTransfer();
          grip.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer }));
        });
      assert.equal(await takesDrops(page), true);
      await page
        .locator("[data-part=sidebar]")
        .getByRole("link", { name: say("frame.cv") })
        .click();
      await shown(page.locator("[data-part=record]"), { timeout: STEP_MS });
      assert.equal(await takesDrops(page), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
