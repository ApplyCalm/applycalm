import assert from "node:assert/strict";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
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

async function previewShots(page: Page, preview: Locator, label: string) {
  await attachmentShot(page, join(shots, `${label}.png`));
  await setPageSize(page, { width: 1280, height: 800 });
  await shown(preview);
  await attachmentShot(page, join(shots, `${label}-wide.png`));
  await setPageSize(page, { width: 960, height: 640 });
  await shown(preview);
}

function checkText(stored: string, preview: string | null) {
  const text = readFileSync(stored, "utf8");
  assert.match(text, /Rana Example/u);
  assert.equal(preview, text);
}

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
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
          const pdf = file("Portfolio (Sample).pdf", "cv.pdf");
          const word = file("شهادة العمل (Example).docx", "cv.docx");
          await pick(page, [pdf, word]);
          await shown(page.getByText(word.name, { exact: true }));
          await send(page, say, "Compare these documents.");
          const feed = page.locator("[data-part=feed]");
          await shown(feed.getByText(word.name, { exact: true }), { timeout: STEP_MS });
          const cards = feed.getByRole("list", { name: say("composer.documents") });
          const names = cards.getByRole("button");
          assert.equal(await names.count(), 2);
          const folder = join(userData, "workspace", "attachments", shownId(page));
          const preview = cards.locator("[data-part=document-text]");
          for (const [i, item] of [pdf, word].entries()) {
            const toggle = cards.getByRole("button", {
              name: say("feed.previewDocument", { name: item.name }),
            });
            await toggle.press("Enter");
            await shown(preview);
            const stored = join(folder, `${i + 1}.txt`);
            checkText(stored, await preview.textContent());
            const copy = cards.getByRole("button", { name: say("feed.copyDocument") });
            await shown(copy);
            assert.ok(await copy.isEnabled());
            await previewShots(page, preview, `${label}-${i}`);
            if (i === 1) {
              // Refuse the copy before it can touch the person's system clipboard.
              unlinkSync(stored);
              await copy.click();
              await shown(cards.getByText(say("feed.copyDocumentFailed")));
              await attachmentShot(page, join(shots, `${label}-failed.png`));
            }
            const hide = cards.getByRole("button", {
              name: say("feed.hideDocument", { name: item.name }),
            });
            assert.equal(await hide.getAttribute("aria-expanded"), "true");
            await hide.press("Enter");
            await shown(preview, { state: "hidden" });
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
}

void test("the app never came to the front while the tests ran", neverInFront);
