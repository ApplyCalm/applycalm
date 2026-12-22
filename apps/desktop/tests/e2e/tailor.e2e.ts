// Tailoring in the real app (ARCHITECTURE §7, steps 3 and 4): Tailor and fill starts a turn whose
// checked changes wait on the card, and Approve CV saves the CV with those kept, as a PDF a reader
// gets whole and a DOCX for Arabic. Claude chose these while the owner was away (Questions 13).
import assert from "node:assert/strict";
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { textOf } from "@applycalm/resume-engine/extract";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn, LUMEN, toFitCard } from "./fit-steps.ts";
import { read, type, untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, runsShown, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { assertInOrder } from "./read-back.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The card with a dropped change, kept in apps/desktop/dist/e2e/tailor for the owner.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "tailor");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
/** A new summary and a line rewritten, in each CV language, both drawn from entry 1, the job. */
const WRITTEN = {
  en: {
    summary: "Frontend engineer who builds the map renderers couriers read.",
    line: "Built the WebGL map renderer couriers read in 12 cities.",
  },
  ar: {
    summary: "مهندسة واجهات تبني محركات الخرائط التي يقرؤها السعاة.",
    line: "بنيت محرك خرائط بتقنية WebGL يقرؤه السعاة في 12 مدينة.",
  },
};
/** The changes the tailoring turn keeps, the skills' new order among them. */
const changes = (language: "en" | "ar") => [
  { kind: "replace_summary", text: WRITTEN[language].summary, cites: [1] },
  { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
  { kind: "rewrite_bullet", entry: 1, bullet: 0, text: WRITTEN[language].line, cites: [1] },
];
/** A change to a line the CV does not have, which the CV engine rejects. */
const REJECTED = { kind: "rewrite_bullet", entry: 1, bullet: 4, text: "Led a team.", cites: [1] };
const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: { patches: [...changes(language), REJECTED] },
      },
    ],
  },
  // Approve CV starts the fill turn, which fill.e2e.ts tests. Here it fills nothing.
  { calls: [] },
];

/** The folder of the one application the app holds. */
function applicationFolder(userData: string): string {
  const root = join(userData, "workspace", "applications");
  const [dir] = readdirSync(root);
  if (dir === undefined) throw new Error("The workspace holds no application folder");
  return join(root, dir);
}

/** Goes from the job link to the tailored CV's card, past the fit card's Tailor and fill. */
async function toCvCard(page: Page, say: Say, summary: string) {
  await importCvs(page);
  const fit = await toFitCard(page, say, PAGES);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  // The card is the innermost section with its heading: the feed around it is a section too.
  const card = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
    .last();
  await shown(card.getByText(summary), { timeout: STEP_MS });
  return card;
}

void test(
  "Tailor and fill runs the tailoring turn, and the changes that pass the checks wait on the person",
  LIMIT,
  async () => {
    const app = await appWith("tailor-kept", "en", turnsIn("en"));
    const say = messagesOf("en");
    try {
      const { page } = app;
      const card = await toCvCard(page, say, WRITTEN.en.summary);
      await untilKind(page, "tailor");
      const events = (await runsShown(page)).flatMap((run) => run.events);
      const tailored = events.find((event) => event.kind === "tailor");
      assert.deepEqual(tailored?.kind === "tailor" ? [tailored.cv, tailored.patches] : [], [
        2,
        changes("en"),
      ]);
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "needsYou");
      await shown(card.getByRole("button", { name: say("workspace.approveCv") }));
    } finally {
      await app.close();
    }
  },
);

/**
 * How the text of `line` is struck or underlined, as the page draws it. A parent's line is drawn
 * through its children's text, so this reads every element from the line up to the page.
 */
const decorationOf = (line: Locator) =>
  line.evaluate((found) => {
    const drawn = new Set<string>();
    for (let at: Element | null = found; at !== null; at = at.parentElement)
      drawn.add(getComputedStyle(at).textDecorationLine);
    return [...drawn].join(" ");
  });

/** Opens `file` once, asserts mode 0600 on its descriptor, and returns its bytes. */
function readPrivateBytes(file: string): Uint8Array {
  const fd = openSync(file, "r");
  try {
    assert.equal(fstatSync(fd).mode & 0o777, keptMode(0o600));
    return new Uint8Array(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

/** What the saved CV reads as: the PDF's text, or for an Arabic CV the DOCX's, which reads whole. */
async function readBack(folder: string, language: "en" | "ar"): Promise<string> {
  const pdf = readPrivateBytes(join(folder, "resume.pdf"));
  readPrivateBytes(join(folder, "resume.json"));
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString("latin1"), "%PDF-");
  if (language === "en") return textOf({ kind: "pdf", bytes: pdf });
  return textOf({ kind: "docx", bytes: readPrivateBytes(join(folder, "resume.docx")) });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the person drops a change on the card, and Approve CV saves the CV with the others`,
    LIMIT,
    async () => {
      const app = await appWith(`tailor-approve-${language}`, language, turnsIn(language));
      const say = messagesOf(language);
      try {
        const { page } = app;
        const card = await toCvCard(page, say, WRITTEN[language].summary);
        // The skills' switch, which its line describes: the order before, then the new one.
        await card.getByRole("switch", { description: /WebGL · TypeScript$/ }).click();
        // Its new line is struck through then, as the card draws a change the person dropped.
        // It is no insertion to a screen reader any more, and its line says that it is dropped.
        await shown(card.locator("ins", { hasText: "WebGL · TypeScript" }), { state: "detached" });
        const dropped = card.getByText(`${say("cv.droppedLine")} WebGL · TypeScript`, {
          exact: true,
        });
        const struck = await dropped.evaluate((line) => getComputedStyle(line).textDecorationLine);
        assert.equal(struck, "line-through");
        // Nothing is deleted either: the line was only offered.
        assert.equal(await dropped.evaluate((line) => line.tagName), "SPAN");
        await card.screenshot({ path: join(shots, `dropped-${language}.png`) });
        // The word is the app's own, so it reads in the app's language over any CV. It is heard
        // and not seen, and a copy of the line leaves it out.
        const word = await dropped.locator("span").evaluate((span) => ({
          lang: span.getAttribute("lang"),
          unheard: span.getAttribute("aria-hidden"),
          width: span.getBoundingClientRect().width,
          copied: getComputedStyle(span).userSelect,
        }));
        assert.deepEqual(word, { lang: language, unheard: null, width: 1, copied: "none" });
        // The old order stays in the CV, so it reads plain: no deleted text, and no strike.
        await shown(card.locator("del", { hasText: "TypeScript · WebGL" }), { state: "detached" });
        assert.equal(
          await decorationOf(card.getByText("TypeScript · WebGL", { exact: true })),
          "none",
        );
        // Approve CV on the card is the step's one main action: the header offers no second one
        // while the changes wait (gap review, finding 5).
        const header = page.locator("header");
        const inHeader = header.getByRole("button", { name: say("workspace.approveCv") });
        assert.equal(await inHeader.count(), 0);
        assert.equal(await header.locator("button.bg-accent").count(), 0);
        const approve = card.getByRole("button", { name: say("workspace.approveCv") });
        assert.equal(await approve.evaluate((button) => button.matches(".bg-accent")), true);
        await approve.click();
        await shown(card.getByText(say("cv.dropped"), { exact: true }), { timeout: STEP_MS });
        const folder = applicationFolder(app.userData);
        const text = await readBack(folder, language);
        // The kept changes print, and the skills keep their order, since the person dropped it.
        const { summary, line } = WRITTEN[language];
        assertInOrder(text, ["Rana Example", summary, line, "TypeScript", "WebGL"]);
        assert.equal(text.includes(LUMEN[language].line), false);
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "inProgress");
        await page.locator("[data-part=sidebar] nav[aria-labelledby] a").first().press("Shift+F10");
        await page.getByRole("option", { name: say("commands.record"), exact: true }).click();
        const record = page.locator("[data-part=record]");
        await shown(record.getByRole("button", { name: say("record.showCv"), exact: true }));
        assert.equal(await record.getByText(say("record.cvSent"), { exact: true }).count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

/** A line the tailoring adds to the job, in each CV language. */
const ADDED = {
  en: "Cut the map's first paint from 4 s to 2 s.",
  ar: "اختصرت زمن ظهور الخريطة من 4 ثوان إلى ثانيتين.",
};

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a line the tailoring adds and a line it removes show on the card, and the saved CV has the one and not the other`,
    LIMIT,
    async () => {
      const added = ADDED[language];
      const patches = [
        { kind: "remove_bullet", entry: 1, bullet: 0, cites: [1] },
        { kind: "add_bullet", entry: 1, before: 1, text: added, cites: [1] },
      ];
      const tailoring = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches } }] };
      const turns = [importTurn(language), { calls: firstTurnCalls(FORM) }, FIT_TURN, tailoring];
      const app = await appWith(`tailor-bullets-${language}`, language, [...turns, { calls: [] }]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        const card = await toCvCard(page, say, added);
        // The removed line stays where it was, struck, above the line that takes its place.
        await shown(card.locator("del", { hasText: LUMEN[language].line }));
        await shown(card.locator("ins", { hasText: added }));
        assertInOrder(await card.innerText(), [LUMEN[language].line, added]);
        // Dropped, the removal leaves its line in the CV, and the line reads plain until it is kept again.
        const removal = card.getByRole("switch").first();
        await removal.click();
        await shown(card.locator("del"), { state: "detached" });
        assert.equal(
          await decorationOf(card.getByText(LUMEN[language].line, { exact: true })),
          "none",
        );
        await removal.click();
        await shown(card.locator("del", { hasText: LUMEN[language].line }));
        await card.getByRole("button", { name: say("workspace.approveCv") }).click();
        await shown(card.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
        const text = await readBack(applicationFolder(app.userData), language);
        assertInOrder(text, ["Rana Example", LUMEN[language].title, added]);
        assert.equal(text.includes(LUMEN[language].line), false);
      } finally {
        await app.close();
      }
    },
  );
}

/** The job's second line, and what the person makes of it in My profile, in each CV language. */
const SECOND = {
  en: { line: "Cut the map's load time by half.", edited: "Cut the map's load time by 60%." },
  ar: {
    line: "اختصرت زمن تحميل الخريطة إلى النصف.",
    edited: "اختصرت زمن تحميل الخريطة بنسبة 60%.",
  },
};

/** Rewrites the job's second line in My profile, and opens the application again. */
async function editSecondLine(page: Page, say: Say, language: "en" | "ar") {
  const sidebar = page.locator("[data-part=sidebar]");
  await sidebar.getByRole("link", { name: say("frame.profile") }).click();
  const { org, title, line } = LUMEN[language];
  await page
    .getByRole("link", { name: say("profile.editWork", { role: title, company: org }) })
    .click();
  await page.getByLabel(say("entry.text")).fill(`${line}\n${SECOND[language].edited}`);
  await page.getByRole("button", { name: say("work.save") }).click();
  await shown(page.locator('[data-screen="profile"]').getByText(SECOND[language].edited), {
    timeout: STEP_MS,
  });
  // The one application, in the sidebar's Working on.
  await sidebar.locator("nav[aria-labelledby]").getByRole("link").click();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a line the person edits in My profile drops its change from the card, and Approve CV saves the CV with the rest`,
    LIMIT,
    async () => {
      const { summary, line: rewritten } = WRITTEN[language];
      const { line, edited } = SECOND[language];
      const patches = [
        { kind: "replace_summary", text: summary, cites: [1] },
        { kind: "rewrite_bullet", entry: 1, bullet: 0, text: rewritten, cites: [1] },
        { kind: "remove_bullet", entry: 1, bullet: 1, cites: [1] },
      ];
      const tailoring = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches } }] };
      const turns = [importTurn(language, [line]), { calls: firstTurnCalls(FORM) }, FIT_TURN];
      const name = `tailor-bound-${language}`;
      const app = await appWith(name, language, [...turns, tailoring, { calls: [] }]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        const card = await toCvCard(page, say, summary);
        await shown(card.locator("del", { hasText: line }));
        assert.equal(await card.getByRole("switch").count(), 3);
        await editSecondLine(page, say, language);
        // The removal named a line that no longer has its words, so it is gone, and the rest stay.
        await shown(card.getByText(edited, { exact: true }), { timeout: STEP_MS });
        assert.equal(await card.getByRole("switch").count(), 2);
        assert.equal(await decorationOf(card.getByText(edited, { exact: true })), "none");
        await card.getByRole("button", { name: say("workspace.approveCv") }).click();
        await shown(card.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
        const text = await readBack(applicationFolder(app.userData), language);
        assertInOrder(text, ["Rana Example", summary, rewritten, edited]);
        assert.equal(text.includes(LUMEN[language].line), false);
        assert.equal(text.includes(line), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test("Approve CV that saves no PDF says so, and the next press saves it", LIMIT, async () => {
  const app = await appWith("tailor-not-saved", "en", turnsIn("en"));
  const say = messagesOf("en");
  try {
    const { page } = app;
    const card = await toCvCard(page, say, WRITTEN.en.summary);
    // A folder where the PDF goes, so the save fails as a full disk or a locked file would.
    const blocked = join(applicationFolder(app.userData), "resume.pdf");
    mkdirSync(blocked);
    const approve = card.getByRole("button", { name: say("workspace.approveCv") });
    await approve.click();
    await shown(card.getByRole("alert").getByText(say("cv.saveFailed")), { timeout: STEP_MS });
    rmSync(blocked, { recursive: true });
    await approve.click();
    await shown(card.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
    assert.equal(await card.getByRole("alert").count(), 0);
    assertInOrder(await readBack(applicationFolder(app.userData), "en"), [WRITTEN.en.summary]);
  } finally {
    await app.close();
  }
});

void test(
  "Codex stopping the tailoring turn after its call offers no Try again, and the changes wait on Approve CV",
  LIMIT,
  async () => {
    const tailoring = {
      calls: [{ name: "ac_resume_propose_diff", arguments: { patches: changes("en") } }],
    };
    const turns = [
      importTurn("en"),
      { calls: firstTurnCalls(FORM) },
      FIT_TURN,
      { ...tailoring, ended: "interrupted" },
      // The fill turn after Approve CV, on the form the job link opened, which types one field.
      { calls: [read, type("First name *", "Rana")] },
    ];
    const app = await appWith("tailor-stopped", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: FORM, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      // No turn is due while the changes wait, so the end offers no Try again, and the person's
      // Approve CV starts the next one.
      await shown(page.getByText(say("run.endedWhy.stopped"), { exact: true }), {
        timeout: STEP_MS,
      });
      await shown(page.getByText(WRITTEN.en.summary));
      assert.equal(await page.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
      await page
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "filled");
      await untilEnded(page, "ended");
      const runs = await runsShown(page);
      assert.deepEqual(
        runs.map((run) => run.state),
        ["ended", "ended", "failed", "ended"],
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
