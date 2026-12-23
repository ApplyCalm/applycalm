// The person's own CV file from the card to the form (ARCHITECTURE §7, step 4): choosing it on the
// CV changes turns the agent's changes off, and the form then holds the bytes the person gave.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts fill-own-file
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  handoff,
  read,
  SUMMARY,
  tabPage,
  turnsIn,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { appWith, attachmentShot, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { wide } from "./frame-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
// The card and the record in each language and appearance, in apps/desktop/dist/e2e/fill-own-file.
const shots = join(import.meta.dirname, "../../dist/e2e/fill-own-file");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// The file fit-steps.ts imports both CVs from.
const GIVEN = readFileSync(
  join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures/cv.pdf"),
);
const READY = "I filled your first name and attached your CV. Read the form, then submit.";
const fillWith = (file: string) => ({
  calls: [
    read,
    type("First name *", "Rana"),
    upload("Resume/CV *", file),
    handoff("ready_to_submit", READY),
  ],
});
const LOOKS = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;

/** The card's two files, its switch for the one change, and the file chosen on it. */
function cardOf(page: Page, say: Say) {
  const files = page.getByRole("radiogroup", { name: say("cv.file"), exact: true });
  const named = (name: string) =>
    files.getByRole("radio", { name: new RegExp(`^${say(name)}`, "u") });
  const chosen = page.locator("[aria-checked=true]");
  const change = page.getByRole("switch", { name: say("cv.keep") });
  return {
    own: named("sentFile.own"),
    ownGoes: named("sentFile.own").and(chosen),
    made: named("sentFile.made"),
    madeGoes: named("sentFile.made").and(chosen),
    change,
    changeKept: change.and(chosen),
  };
}

/** Goes from the import to the card that waits for Approve CV. */
async function toCard(page: Page, say: Say, support?: string) {
  await importCvs(page, support);
  const fit = await toFitCard(page, say, { link: FORM, form: FORM });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await untilEnded(page, "ended");
  return cardOf(page, say);
}

/** The line of the approved card that names the file this employer gets. */
const approvedLine = (page: Page, say: Say) =>
  page.locator("p").filter({ has: page.getByText(say("cv.file"), { exact: true }) });

/** Approves the CV, and waits for the ready card of the form that then holds it. */
async function toReady(page: Page, say: Say) {
  await page.getByRole("button", { name: say("workspace.approveCv") }).click();
  const ready = page.locator("article").filter({ hasText: say("ready.filled") });
  await shown(ready, { timeout: STEP_MS });
  await untilEnded(page, "ended");
  return ready;
}

/** Opens the record of the one application. */
async function toRecord(page: Page) {
  await page.evaluate(() => {
    location.hash = "#applications/1";
  });
  const record = page.locator('section[data-part="record"]');
  await shown(record, { timeout: STEP_MS });
  return record;
}

/** Goes between the two files by the change and by the choice, and ends on the person's own. */
async function turnBoth(card: ReturnType<typeof cardOf>) {
  // With no change on, the own file goes though no one chose it.
  await card.change.click();
  await shown(card.ownGoes);
  await card.change.click();
  await shown(card.madeGoes);
  // The own file turns the change off, and the way back turns it on again.
  await card.own.click();
  await shown(card.ownGoes);
  assert.equal(await card.changeKept.count(), 0);
  await card.made.click();
  await shown(card.madeGoes);
  await shown(card.changeKept);
  await card.own.click();
  await shown(card.ownGoes);
}

/** The bytes the form's CV field holds, with the name the employer sees. */
const heldBy = (tab: Page) =>
  tab.locator("#resume").evaluate(async (input) => {
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    if (file === undefined) throw new Error("The form holds no CV.");
    return { name: file.name, bytes: [...new Uint8Array(await file.arrayBuffer())] };
  });

/** Whether all the words of `name` stand inside the paragraph that holds them. */
const readsWhole = (name: Locator) =>
  name.evaluate((words) => {
    const range = document.createRange();
    range.selectNodeContents(words);
    const drawn = range.getBoundingClientRect();
    const box = words.closest("p")?.getBoundingClientRect();
    return box !== undefined && drawn.left >= box.left - 1 && drawn.right <= box.right + 1;
  });

for (const [language, appearance] of LOOKS) {
  void test(
    `in ${language}, ${appearance}, the person sends their own CV file, and the form gets its bytes`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [fillWith("original/support.pdf")]);
      const app = await appWith(`fill-own-${language}-${appearance}`, language, turns, appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      const shot = (name: string) =>
        attachmentShot(page, join(shots, `${name}-${language}-${appearance}.png`));
      try {
        const card = await toCard(page, say);
        await setPageSize(page, { width: 1440, height: 1000 });
        await shown(card.madeGoes);
        await shown(card.changeKept);
        await shot("card-made");
        await turnBoth(card);
        await shot("card-own");
        const ready = await toReady(page, say);
        for (const words of [say("sentFile.own"), "support.pdf"]) {
          await shown(approvedLine(page, say).getByText(words));
          await shown(ready.getByText(words));
        }
        await shot("ready");
        const held = await heldBy(tabPage(app, FORM));
        assert.equal(held.name, "support.pdf");
        assert.ok(Buffer.from(held.bytes).equals(GIVEN));

        const jobs = join(userData, "workspace", "applications");
        const [folder = ""] = readdirSync(jobs);
        assert.ok(readFileSync(join(jobs, folder, "original", "support.pdf")).equals(GIVEN));
        const beside = readdirSync(join(jobs, folder)).filter((name) => name.startsWith("resume."));
        assert.deepEqual(beside.toSorted(), ["resume.docx", "resume.json", "resume.pdf"]);

        const record = await toRecord(page);
        await shown(record.getByText("support.pdf", { exact: true }), { timeout: STEP_MS });
        await shown(record.getByText(say("sentFile.own"), { exact: true }));
        await shown(record.getByRole("button", { name: say("record.showCvFile") }));
        assert.equal(await record.getByRole("button", { name: say("record.showCv") }).count(), 0);
        await shot("record");
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

// The person keeps the change, or the agent finds that the form takes only the Word file.
for (const language of ["en", "ar"] as const)
  for (const [file, whose, appearance] of [
    ["resume.pdf", "sentFile.made", "light"],
    ["resume.docx", "sentFile.madeWord", "dark"],
  ] as const)
    void test(
      `in ${language}, the card, the form and the record say that ${file} is ApplyCalm's`,
      LIMIT,
      async () => {
        const turns = turnsIn(language, FORM, [fillWith(file)]);
        const app = await appWith(
          `fill-made-${language}-${appearance}`,
          language,
          turns,
          appearance,
        );
        const { page } = app;
        const say = messagesOf(language);
        const shot = (name: string) =>
          attachmentShot(page, join(shots, `${file}-${name}-${language}-${appearance}.png`));
        try {
          const card = await toCard(page, say);
          await setPageSize(page, { width: 1440, height: 1000 });
          if (file === "resume.docx") await card.own.click();
          const ready = await toReady(page, say);
          // Two boxes, as an Arabic label's last letter would join the word after it in one.
          const line = await approvedLine(page, say).innerText();
          assert.ok(line.startsWith(`${say("cv.file")}\n${say(whose)}`), line);
          for (const words of [say(whose), file]) {
            await shown(approvedLine(page, say).getByText(words));
            await shown(ready.getByText(words));
          }
          await shot("ready");
          assert.equal((await heldBy(tabPage(app, FORM))).name, file);
          const record = await toRecord(page);
          await shown(record.getByText(file, { exact: true }), { timeout: STEP_MS });
          await shown(record.getByText(say(whose), { exact: true }));
          await shot("record");
        } finally {
          await app.close();
        }
      },
    );

const LONG =
  "Rana-Example-Support-Engineer-CV-for-Greenhouse-forms-December-2026-final-version.pdf";
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a long file name reads whole in the narrowest pane`,
    LIMIT,
    async () => {
      const [, ...rest] = turnsIn(language, FORM, [fillWith(`original/${LONG}`)]);
      const turns = [importTurn(language, [], undefined, LONG), ...rest];
      const app = await appWith(`fill-long-${language}`, language, turns);
      const { page } = app;
      const say = messagesOf(language);
      const shot = (name: string) =>
        attachmentShot(page, join(shots, `narrow-${name}-${language}-light.png`));
      try {
        const card = await toCard(page, say, LONG);
        // Under 1200 px the agent pane is at its narrowest, 360 px.
        await setPageSize(page, { width: 1100, height: 800 });
        await wide(page, "agent", 360);
        await card.own.click();
        await shown(card.ownGoes);
        const approve = page.getByRole("button", { name: say("workspace.approveCv") });
        await approve.scrollIntoViewIfNeeded();
        await shown(approve);
        await shot("card");
        const ready = await toReady(page, say);
        await ready.scrollIntoViewIfNeeded();
        assert.ok(await readsWhole(ready.getByText(LONG)));
        await shot("ready");
        const approved = approvedLine(page, say);
        await approved.scrollIntoViewIfNeeded();
        assert.ok(await readsWhole(approved.getByText(LONG)));
        await shot("approved");
        const record = await toRecord(page);
        const sent = record.getByText(LONG, { exact: true });
        await shown(sent, { timeout: STEP_MS });
        assert.ok(await readsWhole(sent));
        await shot("record");
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
