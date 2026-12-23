// The person's own CV file from the card to the form (ARCHITECTURE §7, step 4): choosing it on the
// CV changes turns the agent's changes off, and the form then holds the bytes the person gave.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts fill-own-file
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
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
import { appWith, attachmentShot, importCvs, toFitCard } from "./fit-steps.ts";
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
const FILL_TURN = {
  calls: [
    read,
    type("First name *", "Rana"),
    upload("Resume/CV *", "original/support.pdf"),
    handoff("ready_to_submit", READY),
  ],
};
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

for (const [language, appearance] of LOOKS) {
  void test(
    `in ${language}, ${appearance}, the person sends their own CV file, and the form gets its bytes`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [FILL_TURN]);
      const app = await appWith(`fill-own-${language}-${appearance}`, language, turns, appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      const shot = (name: string) =>
        attachmentShot(page, join(shots, `${name}-${language}-${appearance}.png`));
      try {
        await importCvs(page);
        const fit = await toFitCard(page, say, { link: FORM, form: FORM });
        await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        await setPageSize(page, { width: 1440, height: 1000 });

        const card = cardOf(page, say);
        await shown(card.madeGoes);
        await shown(card.changeKept);
        await shot("card-made");
        await turnBoth(card);
        await shot("card-own");
        await page.getByRole("button", { name: say("workspace.approveCv") }).click();

        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        await shown(ready.getByText("support.pdf"));
        await untilEnded(page, "ended");
        await shot("ready");
        const held = await heldBy(tabPage(app, FORM));
        assert.equal(held.name, "support.pdf");
        assert.ok(Buffer.from(held.bytes).equals(GIVEN));

        const jobs = join(userData, "workspace", "applications");
        const [folder = ""] = readdirSync(jobs);
        assert.ok(readFileSync(join(jobs, folder, "original", "support.pdf")).equals(GIVEN));
        const beside = readdirSync(join(jobs, folder)).filter((name) => name.startsWith("resume."));
        assert.deepEqual(beside.toSorted(), ["resume.docx", "resume.json", "resume.pdf"]);

        await page.evaluate(() => {
          location.hash = "#applications/1";
        });
        const record = page.locator('section[data-part="record"]');
        await shown(record.getByText("support.pdf", { exact: true }), { timeout: STEP_MS });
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

void test("the app never came to the front while the tests ran", neverInFront);
