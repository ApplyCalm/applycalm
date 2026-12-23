// Choosing a CV's template on its page and on its form, and the PDF an application makes of it
// (PRD, Screens; DESIGN.md, The CVs page). The scripted Codex imports the CVs, proposes Support and
// tailors one line.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-template
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { inflateSync } from "node:zlib";
import type { CDPSession, Locator, Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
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
// The picker on the CV and on its form, kept in apps/desktop/dist/e2e/cv-template.
const shots = join(import.meta.dirname, "../../dist/e2e/cv-template");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
type Language = "en" | "ar";
const LINE = {
  en: "Built the renderer that couriers read in 12 cities.",
  ar: "بنيت المحرك الذي يقرؤه السعاة في 12 مدينة.",
};
const turnsAfterImport = (language: Language) => [
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: {
          patches: [
            { kind: "rewrite_bullet", entry: 1, bullet: 0, text: LINE[language], cites: [1] },
          ],
        },
      },
    ],
  },
  { calls: [] },
];

const TEMPLATES = ["cvs.classic", "cvs.compact", "cvs.modern"] as const;
type Named = (typeof TEMPLATES)[number];

const picker = (page: Page, say: Say) =>
  page.getByRole("radiogroup", { name: say("cvs.template"), exact: true });
const cardOf = (page: Page, say: Say, name: Named) =>
  picker(page, say).getByRole("radio", { name: new RegExp(`^${say(name)}`, "u") });
// The pictures once they are drawn, and not one of the template before.
const DRAWN = '[data-paper][aria-busy="false"] img';
const sheet = (page: Page) => page.locator(`[data-sheet]${DRAWN}`);

/** Waits until `name` is the one template marked. */
async function marked(page: Page, say: Say, name: Named) {
  await shown(cardOf(page, say, name).and(page.locator("[aria-checked=true]")), {
    timeout: STEP_MS,
  });
  assert.equal(await picker(page, say).getByRole("radio", { checked: true }).count(), 1);
}

/** Waits until the open CV prints in `name`: its chip and its card say so. Returns its sheet. */
async function printsIn(page: Page, say: Say, name: Named) {
  await marked(page, say, name);
  const fact = page.locator("[data-part=record] dl > div").filter({ hasText: say("cvs.template") });
  assert.equal(await fact.locator("dd").textContent(), say(name));
  await shown(sheet(page), { timeout: STEP_MS });
  const picture = await sheet(page).getAttribute("src");
  assert.ok(picture !== null);
  return picture;
}

/** Opens Support, the second CV, on the CVs page. */
async function openCv(page: Page, say: Say) {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await page.locator('[data-part=list] a[href="#cv/2"]').click();
  await shown(sheet(page), { timeout: STEP_MS });
}

/** Chooses Modern on the CV, then Compact on its form, and Modern again. */
async function chooseTwice(page: Page, say: Say, language: Language) {
  const pictures = new Set([await printsIn(page, say, "cvs.classic")]);
  await cardOf(page, say, "cvs.modern").click();
  pictures.add(await printsIn(page, say, "cvs.modern"));
  await cardOf(page, say, "cvs.modern").scrollIntoViewIfNeeded();
  await attachmentShot(page, join(shots, `picker-${language}.png`));

  await page
    .getByRole("link", { name: say("cvs.editNamed", { name: isolated("Support") }) })
    .click();
  await marked(page, say, "cvs.modern");
  await cardOf(page, say, "cvs.compact").click();
  await marked(page, say, "cvs.compact");
  const spare = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.equal(spare, 0, "The window scrolls behind the form");
  await attachmentShot(page, join(shots, `form-${language}.png`));
  await page.getByRole("button", { name: say("cvs.save") }).click();
  await shown(sheet(page), { timeout: STEP_MS });
  const compact = await printsIn(page, say, "cvs.compact");
  pictures.add(compact);
  assert.equal(pictures.size, 3, "Two templates drew one picture");

  // The arrow keys move the choice, as in any group of radios.
  await cardOf(page, say, "cvs.compact").press("ArrowDown");
  assert.notEqual(await printsIn(page, say, "cvs.modern"), compact);
}

/** What a PDF's pages draw, as their operators. */
function drawingOf(pdf: Buffer): string {
  const found = pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g);
  const parts = [...found].map(([, body = ""]) => Buffer.from(body, "latin1"));
  // A zlib stream starts with this byte. The font files in the PDF hold no colour.
  return parts
    .filter((part) => part[0] === 0x78)
    .map((part) => inflateSync(part).toString("latin1"))
    .join("\n");
}

/** Whether a page sets text in Modern's teal, 128 of 255 in green and in blue. */
const isTeal = (pdf: Buffer) => /\b0 0?\.50\d* 0?\.50\d* rg\b/.test(drawingOf(pdf));

async function applyWithIt(page: Page, say: Say) {
  await page.goto("applycalm://app/index.html#workspace");
  const fit = await toFitCard(page, say, { link: forms.pageUrl("employer"), form: FORM });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  const approve = page.getByRole("button", { name: say("workspace.approveCv") });
  await approve.click({ timeout: STEP_MS });
  await shown(page.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a CV prints in the template the person chose, after a restart and tailored for a job`,
    LIMIT,
    async () => {
      const appearance = language === "en" ? "light" : "dark";
      const turns = [importTurn(language)];
      const first = await appWith(`cv-template-${language}`, language, turns, appearance);
      const say = messagesOf(language);
      try {
        await setPageSize(first.page, { width: 1280, height: 900 });
        await importCvs(first.page);
        await openCv(first.page, say);
        await chooseTwice(first.page, say, language);
      } finally {
        await first.close();
      }
      const { userData } = first;
      writeFileSync(
        fakeHarnessFile(userData),
        `${JSON.stringify({ turns: turnsAfterImport(language) })}\n`,
      );
      const again = await startApp(userData);
      try {
        const { page } = again;
        await setPageSize(page, { width: 1280, height: 900 });
        await openCv(page, say);
        await printsIn(page, say, "cvs.modern");
        await applyWithIt(page, say);
        const folder = applicationFolder(userData);
        assertInOrder(await readBack(folder, language), [
          "Rana Example",
          LUMEN[language].title,
          LINE[language],
          "TypeScript",
        ]);
        const pdf = readFileSync(join(folder, "resume.pdf"));
        assert.equal(isTeal(pdf), true, "The PDF is not in Modern");

        // The file made for the application stays as it is when the CV's template changes.
        await openCv(page, say);
        await cardOf(page, say, "cvs.classic").click();
        await printsIn(page, say, "cvs.classic");
        assert.deepEqual(readFileSync(join(folder, "resume.pdf")), pdf);
      } finally {
        await again.close();
      }
    },
  );
}

/** Makes the workspace refuse every change to a CV, as a full disk would. */
function refuseCvChanges(userData: string) {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(`CREATE TRIGGER refuse_save BEFORE UPDATE ON cvs
      BEGIN SELECT RAISE(ABORT, 'refused'); END`);
  } finally {
    db.close();
  }
}

void test("a template that was not saved goes back, and the page says so", LIMIT, async () => {
  const app = await appWith("cv-template-refused", "en", [importTurn("en")]);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await importCvs(page);
    await openCv(page, say);
    refuseCvChanges(app.userData);
    await cardOf(page, say, "cvs.modern").click();
    await shown(page.getByRole("alert").getByText(say("settings.saveFailed")), {
      timeout: STEP_MS,
    });
    await printsIn(page, say, "cvs.classic");
    await attachmentShot(page, join(shots, "not-saved-en.png"));
  } finally {
    await app.close();
  }
});

// A window's width and height, and how many pixels of the screen make one of the page's.
const SCREENS = [
  [1280, 900, 2],
  [960, 640, 2],
  [1280, 900, 1],
  [960, 640, 1],
] as const;

/**
 * How many lines run off the end side of the card's picture, as the screen shows it. `screen` is the
 * session that set the screen's size: a picture taken through another has this Mac's own scale.
 */
async function linesOn(page: Page, card: Locator, screen: CDPSession): Promise<number> {
  const box = await card.locator("[data-paper]").boundingBox();
  assert.ok(box !== null);
  const { data } = await screen.send("Page.captureScreenshot", { format: "png" });
  const read = await page.evaluate(
    async ({ png, column, from, to }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
      if (pen === null) throw new Error("The page has no canvas");
      pen.drawImage(image, 0, 0);
      const scale = image.width / window.innerWidth;
      const height = Math.floor((to - from) * scale);
      const { data: bytes } = pen.getImageData(column * scale, from * scale, 1, height);
      const light = Array.from({ length: height }, (_, at) => bytes[at * 4] ?? 0);
      // The paper is 255. The faintest line, Compact's grey, must still be seen on it.
      const ink = light.map((red) => red < 245);
      const lines = ink.filter((dark, at) => dark && ink[at - 1] !== true).length;
      return { lines, scale, asked: window.devicePixelRatio };
    },
    {
      png: data,
      column: box.x + box.width - 4,
      from: box.y + 4,
      to: box.y + box.height - 4,
    },
  );
  assert.equal(read.scale, read.asked, "The picture is not of the screen the test asked for");
  return read.lines;
}

// Chromium shrinks a picture one way on a graphics card and another way without one.
for (const [withoutGpu, drawn] of [
  [false, "with"],
  [true, "without"],
] as const) {
  void test(
    `every card shows the lines its template prints, on a dense screen and an ordinary one, ${drawn} a graphics card`,
    LIMIT,
    async () => {
      const folder = freshFolder(`cv-template-lines-${drawn}`);
      writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: [importTurn("en")] })}\n`);
      const app = await startApp(folder, { language: "en", appearance: "light" }, { withoutGpu });
      const say = messagesOf("en");
      try {
        const { page } = app;
        await importCvs(page);
        const session = await page.context().newCDPSession(page);
        const seen: Record<string, number> = {};
        for (const [width, height, deviceScaleFactor] of SCREENS) {
          const size = { width, height, deviceScaleFactor, mobile: false };
          await session.send("Emulation.setDeviceMetricsOverride", size);
          // A page opened on the screen, so no picture was taken for another.
          await page.reload();
          await page.goto("applycalm://app/index.html#cv/2");
          await marked(page, say, "cvs.classic");
          for (const name of TEMPLATES) {
            await cardOf(page, say, name).scrollIntoViewIfNeeded();
            await shown(cardOf(page, say, name).locator(DRAWN), { timeout: STEP_MS });
            const where = `${name} at ${width} on a ${deviceScaleFactor}x screen`;
            seen[where] = await linesOn(page, cardOf(page, say, name), session);
          }
        }
        // The CV has two headings, Experience and Skills.
        const missing = Object.entries(seen).filter(([, lines]) => lines !== 2);
        assert.deepEqual(missing, [], "These cards do not show two lines");
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
