// The person's own file of a CV, on the CV's page (ARCHITECTURE §7, step 1; DESIGN.md, The CVs
// page): an import keeps it, the person chooses which file employers get, and a CV whose file is
// gone says so in the words of one that never had any.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-own-file
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
// The page in each language and appearance, kept in apps/desktop/dist/e2e/cv-own-file.
const shots = join(import.meta.dirname, "../../dist/e2e/cv-own-file");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// The file fit-steps.ts imports both CVs from.
const GIVEN = readFileSync(
  join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures/cv.pdf"),
);
const LOOKS = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;

/** Opens Support, the second CV, from another page, so the CVs page reads its CVs again. */
async function openSupport(page: Page, say: Say) {
  const sidebar = page.locator("[data-part=sidebar]");
  await sidebar.getByRole("link", { name: say("frame.profile") }).click();
  await shown(page.locator('[data-screen^="profile"]'), { timeout: STEP_MS });
  await sidebar.getByRole("link", { name: say("frame.cv") }).click();
  await page.locator('[data-part=list] a[href="#cv/2"]').click();
  await shown(page.locator('[data-screen="cv/2"]'), { timeout: STEP_MS });
}

const choice = (page: Page, say: Say, name: string) =>
  page
    .getByRole("radiogroup", { name: say("cvs.sent"), exact: true })
    .getByRole("radio", { name: new RegExp(`^${say(name)}`, "u") });

for (const [language, appearance] of LOOKS) {
  void test(
    `in ${language}, ${appearance}, a CV keeps its file, and the person chooses which one goes`,
    LIMIT,
    async () => {
      const name = `cv-own-file-${language}-${appearance}`;
      const app = await appWith(name, language, [importTurn(language)], appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await importCvs(page);
        const folder = join(userData, "workspace", "cvs", "2");
        assert.deepEqual(readdirSync(folder), ["support.pdf"]);
        assert.ok(readFileSync(join(folder, "support.pdf")).equals(GIVEN));

        await setPageSize(page, { width: 1280, height: 800 });
        await openSupport(page, say);
        // The import left the CV as the file has it, so the file goes until the person says otherwise.
        const chosen = page.locator("[aria-checked=true]");
        const preview = page.getByText(say("cvs.previewMade"), { exact: true });
        const swaps = page.getByText(say("cvs.templateSwaps"), { exact: true });
        await shown(choice(page, say, "sentFile.own").and(chosen), { timeout: STEP_MS });
        await shown(preview);
        await shown(swaps);
        await choice(page, say, "sentFile.made").click();
        await shown(preview, { state: "detached", timeout: STEP_MS });
        assert.equal(await swaps.count(), 0);
        await openSupport(page, say);
        await shown(choice(page, say, "sentFile.made").and(chosen), { timeout: STEP_MS });
        await choice(page, say, "sentFile.own").click();
        await shown(preview, { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `own-${language}-${appearance}.png`));
        await preview.scrollIntoViewIfNeeded();
        await shown(swaps);
        await attachmentShot(page, join(shots, `template-${language}-${appearance}.png`));

        // Another template sends ApplyCalm's PDF, and the page says so with no visit in between.
        const templates = page.getByRole("radiogroup", { name: say("cvs.template"), exact: true });
        await templates
          .getByRole("radio", { name: new RegExp(`^${say("cvs.modern")}`, "u") })
          .click();
        await shown(choice(page, say, "sentFile.made").and(chosen), { timeout: STEP_MS });
        assert.deepEqual([await preview.count(), await swaps.count()], [0, 0]);

        rmSync(folder, { recursive: true });
        await openSupport(page, say);
        await shown(page.getByText(say("cvs.noOwn"), { exact: true }), { timeout: STEP_MS });
        await shown(page.getByRole("button", { name: say("cvs.addOwn") }));
        assert.equal(await page.getByText(say("cvs.previewMade"), { exact: true }).count(), 0);
        await attachmentShot(page, join(shots, `none-${language}-${appearance}.png`));
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
