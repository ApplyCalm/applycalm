import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { count, megabytes } from "../../src/renderer/format.ts";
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
import { firstTurnCalls, send, shownId, toldData, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, drop, paste, pick, png, refusal } from "./picture-steps.ts";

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
    template: "clean-classic",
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

void test(
  "an unsupported file and a full application are caught before reading a blank PDF",
  LIMIT,
  async () => {
    const app = await appWith("attachment-room", "en", turns);
    try {
      const { page } = app;
      await importCvs(page);
      await toFitCard(page, messagesOf("en"), { link, form });
      const results = await page.evaluate(
        async ({ application, blank, image }) => {
          const scan = { name: "scan.pdf", bytes: new Uint8Array(blank) };
          const bad = { name: "other", bytes: new Uint8Array([1, 2, 3]) };
          const pngFile = { name: "project.png", bytes: new Uint8Array(image) };
          const sendFiles = (pictures: (typeof scan)[]) =>
            window.applycalm.sendJobPictures({ application, text: "Check this.", pictures });
          const first = await sendFiles([bad, scan]);
          const full = await sendFiles(Array.from({ length: 20 }, () => pngFile));
          const last = await sendFiles([scan]);
          return { first, full, last };
        },
        {
          application: shownId(page),
          blank: file("scan.pdf", "blank.pdf").bytes,
          image: await drawnPng(page, "Project"),
        },
      );
      assert.deepEqual(results, {
        first: { kept: false, reason: "kind", picture: "other" },
        full: { kept: true },
        last: { kept: false, reason: "count" },
      });
    } finally {
      await app.close();
    }
  },
);

void test(
  "a PDF with an unreadable page names the file and leaves the draft intact",
  LIMIT,
  async () => {
    const app = await appWith("document-page", "en", turns);
    try {
      const { page } = app;
      const say = messagesOf("en");
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const pdf = file("Portfolio.pdf", "cv.pdf");
      // Simulate a missing graphics dictionary without moving the page's byte offsets.
      const at = Buffer.from(pdf.bytes).indexOf("/ExtGState");
      assert.ok(at > 0);
      pdf.bytes[at + 1] = "X".charCodeAt(0);
      await pick(page, [pdf]);
      await shown(page.getByText(pdf.name, { exact: true }), { timeout: STEP_MS });
      await send(page, say, "Review my portfolio.");
      await shown(page.getByText(pdf.name, { exact: true }), { timeout: STEP_MS });
      await refusal(page, say("composer.refused.unreadable", { name: pdf.name }));
      assert.equal(await page.locator("#composer").inputValue(), "Review my portfolio.");
      await page.screenshot({ path: join(shots, "en-page.png") });
    } finally {
      await app.close();
    }
  },
);

void test("a document reaches tailoring before the next action, in send order", LIMIT, async () => {
  const app = await appWith("document-order", "en", turns);
  try {
    const { page, userData } = app;
    await importCvs(page);
    await toFitCard(page, messagesOf("en"), { link, form });
    const result = await page.evaluate(
      async ({ application, bytes }) => {
        const pictures = [{ name: "Proof.docx", bytes: new Uint8Array(bytes) }];
        const [sent] = await Promise.all([
          window.applycalm.sendJobPictures({ application, pictures, text: "First message" }),
          window.applycalm.sendJobMessage({ application, text: "Second message" }),
          window.applycalm.chooseCv({ application, cv: "2", language: "en" }),
        ]);
        const { messages } = await window.applycalm.getJob(application);
        return { sent, texts: messages.map(({ text }) => text) };
      },
      { application: shownId(page), bytes: [...report] },
    );
    await untilKind(page, "tailor");
    const task = toldData(userData).at(-1) ?? "";
    assert.deepEqual(
      { ...result, told: task.includes("Proof.docx") && task.includes("Example project.") },
      { sent: { kept: true }, texts: ["First message", "Second message"], told: true },
    );
  } finally {
    await app.close();
  }
});

for (const later of ["archive", "another job"] as const)
  void test(`a CV choice waits on a document, then comes ${later}`, LIMIT, async () => {
    const work = { calls: firstTurnCalls(form).slice(0, 1), waits: true };
    const app = await appWith(`document-later-${later}`, "en", [...turns.slice(0, 3), work]);
    try {
      const { page } = app;
      await importCvs(page);
      await toFitCard(page, messagesOf("en"), { link, form });
      const result = await page.evaluate(
        async ({ application, bytes, action, secondLink }) => {
          const api = window.applycalm;
          const pictures = [{ name: "Proof.docx", bytes: new Uint8Array(bytes) }];
          const sent = api.sendJobPictures({ application, pictures, text: "Review this." });
          const choice = api.chooseCv({ application, cv: "2", language: "en" });
          const other =
            action === "archive"
              ? await api.moveApplication({ application, status: "archived" })
              : await api.startJob(secondLink, { provider: "codex", model: null });
          // A start answers once the job is kept, and its turn begins after that.
          const atWork = async (id: string) => {
            while (!(await api.getJob(id)).working) await new Promise(requestAnimationFrame);
            return true;
          };
          const [saved] = await Promise.all([sent, choice]);
          const view = await api.getJob(application);
          const chosen = view.runs.some((run) => run.events.some((e) => e.kind === "cvChoice"));
          const working =
            typeof other === "object" && other.kind === "started"
              ? await atWork(other.application)
              : false;
          const waits = (await api.getLine()).entries.some(
            (one) => one.application === application,
          );
          return { saved, chosen, status: view.application.status, working, waits };
        },
        {
          application: shownId(page),
          bytes: [...report],
          action: later,
          secondLink: `${link}?second`,
        },
      );
      // An archive takes the choice back. Another job only takes the agent first.
      const other = later === "another job";
      assert.deepEqual(result, {
        saved: { kept: true },
        chosen: other,
        status: other ? "inProgress" : "archived",
        working: other,
        waits: other,
      });
    } finally {
      await app.close();
    }
  });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a full mixed draft leaves Tailor and fill in reach`,
    LIMIT,
    async () => {
      const app = await appWith(`mixed-draft-${language}`, language, turns);
      try {
        const { page } = app;
        const say = messagesOf(language);
        await importCvs(page);
        const card = await toFitCard(page, say, { link, form });
        const picture = png("form.png", await drawnPng(page, "Portfolio"));
        const files = ["One.docx", "Two.docx", "Three.docx"].map((name) => ({
          name,
          type: "application/octet-stream",
          bytes: [...report],
        }));
        await pick(page, [picture, ...files]);
        await shown(page.getByText("Three.docx", { exact: true }), { timeout: STEP_MS });
        assert.equal(await page.locator("#draft-files-note").count(), 1);
        const words = (language === "en" ? "Portfolio\n" : "أعمالي\n").repeat(20).trim();
        await page.locator("#composer").fill(words);
        await page.screenshot({ path: join(shots, `${language}-mixed.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        const tailor = card.getByRole("button", { name: say("fit.tailor") });
        const reachable = () =>
          tailor.evaluate((button) => {
            button.scrollIntoView({ block: "nearest" });
            const room = button.closest("[data-part=feed]")?.getBoundingClientRect();
            const own = button.getBoundingClientRect();
            // A scroll stops up to half a pixel from the place it is asked for.
            return (
              room !== undefined && own.top >= room.top - 0.5 && own.bottom <= room.bottom + 0.5
            );
          });
        assert.ok(await reachable(), "Tailor and fill needs room above the draft");
        await shown(tailor);
        await page.getByRole("button", { name: say("composer.send") }).click();
        await refusal(page, say("composer.refused.textTotal", { max: count(20_000, language) }));
        assert.ok(await reachable(), "Tailor and fill needs room above the returned draft");
        await attachmentShot(page, join(shots, `${language}-returned.png`));
        const warning = page.locator("[data-part=attach-refused]");
        assert.ok(
          await warning.evaluate((note) => note.scrollHeight <= note.clientHeight),
          "The combined document limit and its remedy should fit without scrolling",
        );
        await shown(tailor);
      } finally {
        await app.close();
      }
    },
  );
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
        assert.equal(await page.locator("#draft-files-note").count(), 1);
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
        assert.equal(await page.locator("#draft-files-note").count(), 0);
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
