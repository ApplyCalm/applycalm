import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { count, megabytes } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, toldData, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drop, paste, pick, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/composer-documents");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [
  IMPORT_TURN,
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] },
];
const file = (name: string, fixture: string) => ({
  name,
  type: "application/octet-stream",
  bytes: [
    ...readFileSync(
      join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures", fixture),
    ),
  ],
});

const documentWith = (summary: string) =>
  cvDocx({
    language: "en",
    direction: "ltr",
    name: "Rana Example",
    title: "Portfolio",
    contact: [],
    summary,
    skillsHeading: "Skills",
    skills: [],
    sections: [],
  });
const report = documentWith("Example project. ".repeat(450));
const large = documentWith("Project notes. ".repeat(700_000));

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a DOCX over the unpacked size limit stays in the draft`,
    LIMIT,
    async () => {
      const app = await appWith(`document-size-${language}`, language, turns);
      try {
        const { page } = app;
        const say = messagesOf(language);
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const name = "Portfolio.docx";
        assert.ok(large.length < 10 * 1024 * 1024);
        await pick(page, [{ name, bytes: [...large], type: "application/octet-stream" }]);
        await shown(page.getByText(name, { exact: true }), { timeout: STEP_MS });
        const words = language === "en" ? "Read these notes." : "اقرأ هذه الملاحظات.";
        await send(page, say, words);
        await refusal(
          page,
          say("composer.refused.expanded", { name, size: megabytes(10, language) }),
        );
        assert.equal(await page.locator("#composer").inputValue(), words);
        await shown(page.getByRole("button", { name: say("composer.removePicture", { name }) }));
        await page.screenshot({ path: join(shots, `${language}-expanded.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        await shown(page.locator("[data-part=attach-refused]"));
        const sendButton = page.getByRole("button", { name: say("composer.send") });
        const box = await sendButton.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= 640);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, documents over the combined text limit stay in the draft`,
    LIMIT,
    async () => {
      const app = await appWith(`document-total-${language}`, language, turns);
      try {
        const { page } = app;
        const say = messagesOf(language);
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const files = ["A.docx", "B.docx", "C.docx"].map((name) => ({
          name,
          bytes: [...report],
          type: "application/octet-stream",
        }));
        await pick(page, files);
        await shown(page.getByText("C.docx", { exact: true }), { timeout: STEP_MS });
        const words = language === "en" ? "Compare these reports." : "قارن بين التقارير.";
        await send(page, say, words);
        await refusal(page, say("composer.refused.textTotal", { max: count(20_000, language) }));
        assert.equal(await page.locator("#composer").inputValue(), words);
        for (const { name } of files)
          await shown(page.getByRole("button", { name: say("composer.removePicture", { name }) }));
        await page.screenshot({ path: join(shots, `${language}-total.png`) });
        await page
          .getByRole("button", { name: say("composer.removePicture", { name: "C.docx" }) })
          .click();
        await page.getByRole("button", { name: say("composer.send") }).click();
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText("A.docx", { exact: true }), { timeout: STEP_MS });
        await shown(feed.getByText("B.docx", { exact: true }));
        assert.equal(await feed.getByText("C.docx", { exact: true }).count(), 0);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, remove an unreadable document and send PDF and Word text`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-documents-${language}`, language, turns);
      try {
        const { page, userData } = app;
        const say = messagesOf(language);
        await importCvs(page);
        const card = await toFitCard(page, say, { link, form });
        await setPageSize(page, { width: 960, height: 640 });
        const pdf = file("Portfolio.pdf", "cv.pdf");
        // PDF.js can recover a document missing the final marker.
        const end = Buffer.from(pdf.bytes).lastIndexOf("%%EOF");
        assert.ok(end > 0);
        pdf.bytes.splice(end);
        const word = file("شهادة.docx", "cv.docx");
        const blank = file("scan.pdf", "blank.pdf");
        await pick(page, [pdf]);
        await shown(page.getByText(pdf.name, { exact: true }), { timeout: STEP_MS });
        assert.equal(await paste(page, word), true);
        await shown(page.getByText(word.name, { exact: true }), { timeout: STEP_MS });
        await drop(page, blank);
        await shown(page.getByText(blank.name, { exact: true }), { timeout: STEP_MS });
        const words = language === "en" ? "Compare these documents." : "قارن بين الملفين.";
        await send(page, say, words);
        await refusal(page, say("composer.refused.noText", { name: blank.name }));
        assert.equal(await page.locator("#composer").inputValue(), words);
        const remove = page.getByRole("button", {
          name: say("composer.removePicture", { name: blank.name }),
        });
        const submit = page.getByRole("button", { name: say("composer.send") });
        for (const control of [remove, page.locator("#composer"), submit]) {
          const box = await control.boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0);
          assert.ok(box.x + box.width <= 960 && box.y + box.height <= 640);
        }
        await setPageSize(page, { width: 1280, height: 800 });
        await shown(remove);
        await page.screenshot({ path: join(shots, `${language}-refusal.png`) });
        await remove.click();
        await shown(page.getByText(pdf.name, { exact: true }));
        await page.screenshot({ path: join(shots, `${language}-draft.png`) });
        await submit.click();
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText(pdf.name, { exact: true }), { timeout: STEP_MS });
        await shown(feed.getByText(word.name, { exact: true }));
        await page.screenshot({ path: join(shots, `${language}-feed.png`) });
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        await untilKind(page, "tailor");
        const task = toldData(userData).at(-1) ?? "";
        assert.match(task, /Portfolio\.pdf/);
        assert.match(task, /شهادة\.docx/);
        assert.equal(task.match(/Rana Example/g)?.length, 2);
        assert.doesNotMatch(task, /scan\.pdf/);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
