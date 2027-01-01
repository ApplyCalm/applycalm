import assert from "node:assert/strict";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { closed, counted, fieldOf, findFacts, openFind } from "./find-steps.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  IMPORT_TURN,
  importCvs,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { pick } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/sent-document");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];

function file(name: string, source: string) {
  const folder = join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures");
  return { name, type: "application/octet-stream", bytes: [...readFileSync(join(folder, source))] };
}

const PLAN = "The garden plan of the made-up portfolio";
/** A PDF of one page that says PLAN, which the CV in the other document does not. */
function planPdf(): number[] {
  const words = `BT /F1 12 Tf 72 720 Td (${PLAN}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${words.length} >>\nstream\n${words}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const body = objects.map((object, at) => `${at + 1} 0 obj\n${object}\nendobj\n`).join("");
  return [...Buffer.from(`%PDF-1.4\n${body}trailer\n<< /Size 6 /Root 1 0 R >>\n%%EOF\n`, "latin1")];
}

async function openDocument(cards: Locator, buttonName: string) {
  const toggle = cards.getByRole("button", { name: buttonName });
  await toggle.press("Enter");
  await shown(cards.locator("[data-part=document-text]"));
  assert.equal(await cards.locator("svg.lucide-eye").count(), 1);
  assert.equal(await cards.locator("svg.lucide-eye-off").count(), 1);
  assert.equal(await cards.locator('li:has([aria-expanded="true"]) svg.lucide-eye-off').count(), 1);
  assert.equal(await cards.locator('li:has([aria-expanded="false"]) svg.lucide-eye').count(), 1);
  return toggle;
}

async function previewShots(page: Page, preview: Locator, label: string) {
  await attachmentShot(page, join(shots, `${label}.png`));
  await setPageSize(page, { width: 1280, height: 800 });
  await shown(preview);
  await attachmentShot(page, join(shots, `${label}-wide.png`));
  await setPageSize(page, { width: 960, height: 640 });
  await shown(preview);
}

function checkText(stored: string, preview: string | null, says: string) {
  const text = readFileSync(stored, "utf8");
  assert.ok(text.includes(says), text);
  assert.equal(preview, text);
}

function markOtherKind(userData: string, name: string) {
  const store = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    store.exec("PRAGMA busy_timeout = 5000");
    const change = store.prepare("UPDATE attachments SET kind = 'example' WHERE name = ?");
    assert.equal(change.run(name).changes, 1);
  } finally {
    store.close();
  }
}

void test("in en, typing a filename leaves it as plain text", LIMIT, async () => {
  const app = await appWith("typed-name-en", "en", turns);
  const { page } = app;
  const say = messagesOf("en");
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const name = "Portfolio.pdf";
    await send(page, say, name);
    const feed = page.locator("[data-part=feed]");
    await shown(feed.getByText(name, { exact: true }), { timeout: STEP_MS });
    assert.equal(await feed.getByRole("list", { name: say("composer.documents") }).count(), 0);
    assert.equal(
      await feed.getByRole("button", { name: say("feed.previewDocument", { name }) }).count(),
      0,
    );
    assert.equal(
      await feed.locator('[data-from="person"] button, [data-from="person"] a').count(),
      0,
    );
    await pick(page, [file(name, "cv.pdf")]);
    await shown(page.getByRole("button", { name: say("composer.removePicture", { name }) }));
    await send(page, say, "Read the attachment.");
    const previews = feed.getByRole("button", { name: say("feed.previewDocument", { name }) });
    await shown(previews, { timeout: STEP_MS });
    const mention = "See " + name;
    await send(page, say, mention);
    await shown(feed.getByText(mention, { exact: true }), { timeout: STEP_MS });
    assert.equal(await previews.count(), 1);
    assert.equal(await feed.getByRole("list", { name: say("composer.documents") }).count(), 1);
    assert.equal(
      await feed
        .locator('[data-from="person"]')
        .filter({ hasText: mention })
        .locator("button, a")
        .count(),
      0,
    );
  } finally {
    await app.close();
  }
});

void test("in en, keyboard users can tell two long unfamiliar names apart", LIMIT, async () => {
  const app = await appWith("long-files-en", "en", turns);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const common = "Portfolio-" + "Example".repeat(9);
    const names = [common + "-first.example", common + "-second.example"] as const;
    await pick(
      page,
      names.map((name) => file(name, "cv.pdf")),
    );
    await shown(page.getByText(names[1], { exact: true }));
    await send(page, say, "Compare the names.");
    const feed = page.locator("[data-part=feed]");
    await shown(feed.getByText("Compare the names.", { exact: true }), { timeout: STEP_MS });
    const id = shownId(page);
    await page.evaluate(() => {
      location.hash = "#applications";
    });
    await shown(page.locator("main li").first());
    for (const name of names) markOtherKind(userData, name);
    await page.evaluate((key) => {
      location.hash = `#workspace/${key}`;
    }, id);
    const list = feed.getByRole("list", { name: say("feed.otherFiles") });
    await shown(list, { timeout: STEP_MS });
    for (const name of names) {
      const label = list.getByText(name, { exact: true });
      assert.ok(await label.evaluate((row) => row.scrollWidth <= row.clientWidth), name);
    }
    await attachmentShot(page, join(shots, "long-en.png"));
    await openFind(page, say);
    await fieldOf(page, say).fill("second.example");
    await counted(page, 1);
    assert.ok((await findFacts(page)).inView);
  } finally {
    await app.close();
  }
});

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language} and ${appearance}, an unfamiliar attachment shows only its name`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`other-file-${label}`, language, turns, appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 960, height: 640 });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const other = file("ملف (Sample).example", "cv.pdf");
        const known = file("Portfolio.pdf", "cv.pdf");
        await pick(page, [other, known]);
        await shown(page.getByText(known.name, { exact: true }));
        await send(page, say, "Review the portfolio.");
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText(other.name, { exact: true }), { timeout: STEP_MS });
        const id = shownId(page);
        await page.evaluate(() => {
          location.hash = "#applications";
        });
        await shown(page.locator("main li").first());
        markOtherKind(userData, other.name);
        const view = await page.evaluate((key) => window.applycalm.getJob(key), id);
        assert.equal(view.messages.at(-1)?.documents?.length, 1);
        await page.evaluate((key) => {
          location.hash = `#workspace/${key}`;
        }, id);
        const name = feed.getByText(other.name, { exact: true });
        await shown(name, { timeout: STEP_MS });
        const otherFiles = feed.getByRole("list", { name: say("feed.otherFiles") });
        assert.equal(await otherFiles.textContent(), other.name);
        assert.equal(await name.getAttribute("dir"), "auto");
        assert.equal(
          await feed
            .getByRole("button", { name: say("feed.previewDocument", { name: other.name }) })
            .count(),
          0,
        );
        await shown(
          feed.getByRole("button", { name: say("feed.previewDocument", { name: known.name }) }),
        );
        await previewShots(page, name, `other-${label}`);
        await shown(feed.getByText(say("feed.otherFilesNote"), { exact: true }));
      } finally {
        await app.close();
      }
    },
  );
}

for (const action of ["find", "scroll"] as const) {
  void test(`in en, ${action} in activity with a sent document`, LIMIT, async () => {
    const app = await appWith(`document-${action}-en`, "en", turns);
    const { page } = app;
    const say = messagesOf("en");
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      await setPageSize(page, { width: 960, height: 640 });
      const pdf = file("Portfolio.pdf", "cv.pdf");
      await pick(page, [pdf]);
      await shown(page.getByText(pdf.name, { exact: true }));
      await send(page, say, "Review these pages.");
      const feed = page.locator("[data-part=feed]");
      const toggle = feed.getByRole("button", {
        name: say("feed.previewDocument", { name: pdf.name }),
      });
      await shown(toggle, { timeout: STEP_MS });
      if (action === "find") {
        await openFind(page, say);
        await fieldOf(page, say).fill(pdf.name);
        await counted(page, 1);
        assert.ok((await findFacts(page)).inView);
        await page.keyboard.press("Escape");
        await closed(page);
      } else {
        await toggle.evaluate((button) => {
          const list = button.closest("[data-part=feed]");
          if (
            !(button instanceof HTMLButtonElement) ||
            !list ||
            list.scrollHeight <= list.clientHeight
          )
            throw new Error("Expected a scrollable feed and a preview button");
          button.scrollIntoView({ block: "center" });
          button.click();
          list.scrollTop = 0;
        });
        await shown(feed.locator("[data-part=document-text]"));
        assert.equal(await feed.evaluate((list) => list.scrollTop), 0);
      }
    } finally {
      await app.close();
    }
  });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language} and ${appearance}, preview the text kept for each sent document`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`sent-documents-${label}`, language, turns, appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        await setPageSize(page, { width: 960, height: 640 });
        const pdf = { ...file("Portfolio (Sample).pdf", "cv.pdf"), bytes: planPdf() };
        const word = file("شهادة العمل (Example).docx", "cv.docx");
        await pick(page, [pdf, word]);
        await shown(page.getByText(word.name, { exact: true }));
        await send(page, say, "Compare these documents.");
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText(word.name, { exact: true }), { timeout: STEP_MS });
        const cards = feed.getByRole("list", { name: say("composer.documents") });
        const names = cards.getByRole("button");
        assert.equal(await names.count(), 2);
        const eyes = cards.locator("svg.lucide-eye");
        assert.equal(await eyes.count(), 2);
        await attachmentShot(page, join(shots, `${label}-closed.png`));
        const folder = join(userData, "workspace", "attachments", shownId(page));
        const preview = cards.locator("[data-part=document-text]");
        for (const [i, item] of [pdf, word].entries()) {
          const buttonName = say("feed.previewDocument", { name: item.name });
          const toggle = await openDocument(cards, buttonName);
          const stored = join(folder, `${i + 1}.txt`);
          checkText(stored, await preview.textContent(), item === pdf ? PLAN : "Rana Example");
          const copy = cards.getByRole("button", { name: say("feed.copyDocument") });
          await shown(copy);
          assert.ok(await copy.isEnabled());
          await previewShots(page, preview, `${label}-${i}`);
          if (i === 1) {
            // Refuse the copy before it can touch the person's system clipboard.
            unlinkSync(stored);
            await checkCopyPlace(feed, copy, cards.getByText(say("feed.copyDocumentFailed")));
            await attachmentShot(page, join(shots, `${label}-failed.png`));
          }
          const hide = cards.getByRole("button", {
            name: say("feed.hideDocument", { name: item.name }),
          });
          assert.equal(await hide.getAttribute("aria-expanded"), "true");
          await hide.press("Enter");
          await shown(preview, { state: "hidden" });
          assert.equal(await eyes.count(), 2);
          assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        }
        await names.nth(1).click();
        await shown(cards.getByText(say("feed.documentGone")));
        await attachmentShot(page, join(shots, `${label}-gone.png`));
        assert.equal(await preview.count(), 0);
        assert.equal(
          await cards.getByRole("button", { name: say("feed.copyDocument") }).count(),
          0,
        );
      } finally {
        await app.close();
      }
    },
  );
}

async function checkCopyPlace(feed: Locator, copy: Locator, warning: Locator) {
  await feed.evaluate((list) => {
    list.scrollTop = list.scrollHeight;
  });
  await shown(copy);
  const before = await feed.evaluate((list) => list.scrollTop);
  await copy.click();
  await shown(warning);
  assert.equal(await feed.evaluate((list) => list.scrollTop), before, "Copy moved the feed");
  await copy.press("Enter");
  await shown(warning);
  assert.ok(await copy.evaluate((button) => document.activeElement === button));
  assert.ok(
    await warning.evaluate((note) => {
      const list = note.closest("[data-part=feed]");
      const end = list?.parentElement?.querySelector(":scope > div:not([data-part=rail]) > button");
      const box = note.getBoundingClientRect();
      return end === undefined || end === null || end.getBoundingClientRect().top >= box.bottom;
    }),
    "Scroll to end must clear the warning",
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
