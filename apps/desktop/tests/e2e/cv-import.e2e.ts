// CV import through the real app, in English and in Arabic (ENGINEERING §2.3): the person drops a
// CV, the fake harness hands back what it holds, the person edits one entry, unticks another and
// presses Save, and My profile holds the rest in their words (ARCHITECTURE §7, step 1). The CVs
// page then lists the CV the import kept, and still reads once the person removes an entry it shows.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];

/** The study the CV shows, which the person removes from My profile at the end. */
const STUDY = "BSc in Computing";

/** A job the files date by its end alone, and the entry under it. */
const SHOP = { org: "Harbor Books", role: "Bookseller", entry: "Shop window displays", end: 2019 };

/** The shop job and its entry, as the agent hands them back for `file`. */
const shopEntries = (file: string) => [
  {
    files: [file],
    id: "shop",
    type: "role",
    org: SHOP.org,
    title: SHOP.role,
    startDate: null,
    endDate: String(SHOP.end),
    bullets: [],
    skills: [],
  },
  {
    files: [file],
    id: "window",
    type: "project",
    org: SHOP.org,
    title: SHOP.entry,
    startDate: null,
    endDate: null,
    bullets: ["Dressed the shop window each month."],
    skills: [],
  },
];

/** What the agent hands back for one dropped file, named as the person's computer names it. */
function proposal(file: string) {
  const entry = { startDate: null, endDate: null, bullets: [], skills: [], files: [file] };
  return {
    cvs: [
      {
        file,
        language: "en",
        name: "Support",
        title: "Support engineer",
        summary: "",
        contact: {
          fullName: "Rana Example",
          email: "rana@example.com",
          phone: null,
          location: null,
          links: [],
        },
        entryIds: ["orchard", "help", "refunds", "degree"],
      },
    ],
    entries: [
      {
        ...entry,
        id: "orchard",
        type: "role",
        org: "Orchard Lane",
        title: "Support engineer",
        startDate: "2021-03",
      },
      {
        ...entry,
        id: "help",
        type: "project",
        org: "Orchard Lane",
        title: "Help pages",
        bullets: ["Wrote the help pages people read first."],
        skills: ["Writing"],
      },
      {
        ...entry,
        id: "refunds",
        type: "achievement",
        org: "Orchard Lane",
        title: "Refund tickets",
        bullets: ["Cut the refund tickets by a third."],
      },
      {
        ...entry,
        id: "degree",
        type: "education",
        org: "Northgate College",
        title: STUDY,
        startDate: "2016",
        endDate: "2019",
      },
      ...shopEntries(file),
    ],
  };
}

/** The year the shop job ended, as the page writes a year in its language. */
const shopYear = (page: Page) =>
  page.evaluate(
    (end) =>
      new Intl.NumberFormat(document.documentElement.lang, { useGrouping: false }).format(end),
    SHOP.end,
  );

/** The text of `part`, which must hold the year the shop job ended, and not as a job held now. */
async function showsShopYear(page: Page, say: Say, part: Locator): Promise<void> {
  await shown(part, { timeout: STEP_MS });
  const [text, end] = [await part.innerText(), await shopYear(page)];
  assert.ok(text.includes(end), text);
  assert.ok(!text.includes(say("profile.toNow", { from: end })), text);
}

/**
 * The shop job, dated by its end alone, shows that year on My profile and above a new entry's
 * fields, as it did in the review.
 */
async function checkShopYears(page: Page, say: Say): Promise<void> {
  const screen = page.locator('[data-screen="profile"]');
  await showsShopYear(page, say, screen.locator(`[data-entry="${SHOP.org} · ${SHOP.role}"]`));
  await page.getByRole("link", { name: say("profile.addEntryTo", { company: SHOP.org }) }).click();
  const form = page.locator('[data-screen$="/new"]');
  await showsShopYear(
    page,
    say,
    form.locator("p", { has: page.getByText(SHOP.org, { exact: true }) }),
  );
}

/** Drops one file on the import's drop zone, as a person drags it from their files. */
async function dropFile(page: Page, file: string): Promise<void> {
  await page.locator("[data-part=drop]").evaluate(
    (zone, sent) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(sent.bytes)], sent.name));
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    },
    { name: file, bytes: CV_PDF },
  );
}

/** The person's own words for the entry they edit in the review. */
const EDITED = {
  name: "Help centre pages",
  text: "Wrote the help pages people read first.\nCut the refund tickets by a third.",
};

/** A field of the open entry, by its label and the entry's name as the row shows it. */
const entryField = (page: Page, say: Say, label: string, entry: string) =>
  page.getByLabel(`${say(label)} ${say("import.entryFieldOf", { entry })}`.trim(), { exact: true });

/**
 * Opens Help pages in place and writes the person's words over the agent's. A Save with its name
 * cleared opens the entry again and says the name is needed, and nothing is saved.
 */
async function editHelpPages(page: Page, say: Say): Promise<void> {
  await page
    .getByRole("button", { name: say("profile.editEntry", { entry: "Help pages" }) })
    .click();
  await entryField(page, say, "entry.text", "Help pages").fill(EDITED.text);
  await entryField(page, say, "entry.name", "Help pages").fill("");
  await page.getByRole("button", { name: say("import.done") }).click();
  await page.getByRole("button", { name: say("import.save") }).click();
  await shown(page.getByText(say("form.required"), { exact: true }), { timeout: STEP_MS });
  await entryField(page, say, "entry.name", "").fill(EDITED.name);
  await page.getByRole("button", { name: say("import.done") }).click();
  await shown(page.getByRole("checkbox", { name: EDITED.name }));
}

/** The page's own width of an A4 sheet's picture, which is drawn at twice its CSS pixels. */
const SHEET_PIXELS = 794 * 2;

/**
 * Opens the CVs page, where the import's CV is listed as not used yet and open, with the entries
 * it shows in its order and the picture of its printed page.
 */
async function checkCvsPage(page: Page, say: Say): Promise<void> {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("heading", { name: "Support" }), { timeout: STEP_MS });
  assert.equal(await page.getByText(say("cvs.notUsed"), { exact: true }).count(), 2);
  assert.deepEqual(await record.locator("[data-entry]").allInnerTexts(), [
    "Support engineer",
    EDITED.name,
    "BSc in Computing",
  ]);
  const sheet = record.locator("[data-sheet] img");
  await shown(sheet, { timeout: STEP_MS });
  assert.equal(
    await sheet.evaluate((picture) =>
      picture instanceof HTMLImageElement ? picture.naturalWidth : 0,
    ),
    SHEET_PIXELS,
  );
}

/**
 * Removes the study the CV shows from My profile. The dialog names the CV, and the CVs page then
 * shows the CV without it, with its sheet drawn again.
 */
async function removeStudy(page: Page, say: Say): Promise<void> {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.profile") })
    .click();
  await page.getByRole("link", { name: say("profile.editEntry", { entry: STUDY }) }).click();
  await page.getByRole("button", { name: say("study.remove") }).click();
  const dialog = page.getByRole("alertdialog", { name: say("remove.title", { name: STUDY }) });
  await shown(dialog.getByText(say("remove.cvs")), { timeout: STEP_MS });
  assert.deepEqual(await dialog.locator("li").allInnerTexts(), ["Support"]);
  await dialog.getByRole("button", { name: say("remove.confirm") }).click();
  await shown(page.locator('[data-screen="profile"]').getByText(say("profile.noStudies")));
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("heading", { name: "Support" }), { timeout: STEP_MS });
  assert.deepEqual(await record.locator("[data-entry]").allInnerTexts(), [
    "Support engineer",
    EDITED.name,
  ]);
  await shown(record.locator("[data-sheet] img"), { timeout: STEP_MS });
}

async function importCv(page: Page, say: Say, file: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await page.getByRole("button", { name: say("cvs.add") }).click();
  await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
  await dropFile(page, file);
  await shown(page.getByText(say("import.read"), { exact: true }), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("import.find") }).click();
  await shown(page.getByText(say("import.found"), { exact: true }), { timeout: STEP_MS });
  await shown(page.getByRole("heading", { name: say("import.otherEntries") }));
  await showsShopYear(page, say, page.getByRole("heading", { name: new RegExp(SHOP.org) }));
  await editHelpPages(page, say);
  await page.getByRole("checkbox", { name: "Refund tickets" }).click();
  await page.getByRole("button", { name: say("import.save") }).click();
  await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
}

for (const [language, file] of [
  ["en", "rana.pdf"],
  ["ar", "رنا.pdf"],
] as const) {
  void test(
    `in ${language}, a CV dropped on the import fills My profile, the CVs page lists it, and a removal reaches it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`cv-import-${language}`);
      const calls = [{ name: "ac_profile_import_propose", arguments: proposal(file) }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        await importCv(app.page, messagesOf(language), file);
        const profile = await app.page.evaluate(() => window.applycalm.getProfile());
        assert.equal(profile.contact?.name, "Rana Example");
        assert.equal(profile.contact?.email, "rana@example.com");
        assert.deepEqual(
          profile.jobs.map(({ company, role, from, to, entries }) => ({
            company,
            role,
            from,
            to,
            entries: entries.map((entry) => [entry.name, entry.text]),
          })),
          [
            {
              company: "Orchard Lane",
              role: "Support engineer",
              from: 2021,
              to: undefined,
              entries: [[EDITED.name, EDITED.text]],
            },
            {
              company: SHOP.org,
              role: SHOP.role,
              from: undefined,
              to: SHOP.end,
              entries: [[SHOP.entry, "Dressed the shop window each month."]],
            },
          ],
        );
        assert.deepEqual(
          profile.studies.map(({ id: _id, ...study }) => study),
          [{ what: "BSc in Computing", where: "Northgate College", from: 2016, to: 2019 }],
        );
        await checkShopYears(app.page, messagesOf(language));
        await checkCvsPage(app.page, messagesOf(language));
        await removeStudy(app.page, messagesOf(language));
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
