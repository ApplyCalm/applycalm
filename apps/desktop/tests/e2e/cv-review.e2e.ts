import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { textOf } from "@applycalm/resume-engine/extract";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { SUMMARY, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, importCvs, LUMEN, toFitCard } from "./fit-steps.ts";
import { runsShown, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const revised = {
  en: "Drew delivery routes in ten cities.",
  ar: "رسمت مسارات التوصيل في عشر مدن.",
};

async function notices(button: Locator, previous: string) {
  return button.evaluateHandle((node, old) => {
    const card = node.closest("section");
    if (!card) throw new Error("The approval button has no card.");
    const seen = new Set<string>();
    let retryOnOldCard = false;
    const watch = new MutationObserver(() => {
      const text = card.querySelector('[role="alert"]')?.textContent;
      if (text) seen.add(text);
      if (text && card.textContent?.includes(old) && node.matches(":enabled"))
        retryOnOldCard = true;
    });
    watch.observe(card, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => {
      watch.disconnect();
      return { alerts: [...seen], retryOnOldCard };
    };
  }, previous);
}

async function editOpenCv(page: Page, language: "en" | "ar") {
  const say = messagesOf(language);
  await importCvs(page);
  const fit = await toFitCard(page, say, { link: form, form });
  await fit.getByRole("button", { name: say("fit.tailor") }).click();
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await untilEnded(page, "ended");
  // Save through the profile bridge so the card stays open with its original wording.
  await page.evaluate(async (text) => {
    const { jobs, marks } = await window.applycalm.getProfile();
    const [job] = jobs;
    if (!job?.work) throw new Error("The imported job has no work.");
    await window.applycalm.saveJobWork({
      jobId: job.id,
      text,
      skills: job.work.skills,
      mark: marks.rows[job.id]?.row ?? "",
    });
  }, revised[language]);
  await shown(page.getByText(LUMEN[language].line, { exact: true }));
  return page.getByRole("button", { name: say("workspace.approveCv") });
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, reloading a changed CV after a failed read does not approve it`,
    LIMIT,
    async () => {
      const app = await appWith(
        `cv-reload-${language}`,
        language,
        turnsIn(language, form, [{ calls: [] }]),
      );
      const { page } = app;
      const say = messagesOf(language);
      try {
        const approve = await editOpenCv(page, language);
        // Only the job refresh lists the form pictures. The approval can still read the CV.
        const pictures = join(app.userData, "workspace", "attachments");
        mkdirSync(pictures, { recursive: true });
        const blocked = join(pictures, shownId(page));
        writeFileSync(blocked, "", { flag: "wx" });
        await approve.click();
        const reload = page.getByRole("button", { name: say("cv.reload") });
        await shown(reload, { timeout: STEP_MS });
        await shown(page.getByText(say("cv.reloadFailed"), { exact: true }));
        assert.equal(await approve.count(), 0);
        await shown(page.getByText(LUMEN[language].line, { exact: true }));
        unlinkSync(blocked);
        await reload.click();
        await shown(page.getByText(revised[language], { exact: true }), { timeout: STEP_MS });
        await shown(page.getByText(say("cv.changed"), { exact: true }));
        const events = (await runsShown(page)).flatMap((run) => run.events);
        assert.equal(
          events.some((event) => event.kind === "tailorApproved"),
          false,
        );
        await approve.click();
        await untilKind(page, "tailorApproved");
      } finally {
        await app.close();
      }
    },
  );

void test("in ar, an edit while the CV card stays open needs a fresh approval", LIMIT, async () => {
  const app = await appWith("cv-review-ar", "ar", turnsIn("ar", form, [{ calls: [] }]));
  const { page } = app;
  const say = messagesOf("ar");
  try {
    const approve = await editOpenCv(page, "ar");
    const messages = await notices(approve, LUMEN.ar.line);
    await approve.click();
    await shown(page.getByText(revised.ar, { exact: true }), { timeout: STEP_MS });
    const root = join(app.userData, "workspace", "applications");
    const [folder] = readdirSync(root);
    assert.ok(folder);
    const at = join(root, folder);
    assert.deepEqual(
      readdirSync(at).filter((name) => name.startsWith("resume.")),
      [],
    );
    const events = (await runsShown(page)).flatMap((run) => run.events);
    assert.equal(
      events.some((event) => event.kind === "tailorApproved"),
      false,
    );
    const alert = page.locator("section").filter({ has: approve }).last().getByRole("alert");
    await shown(alert);
    assert.equal(await alert.innerText(), say("cv.changed"));
    const profile = page.getByRole("link", { name: say("import.openProfile"), exact: true });
    assert.equal(await profile.getAttribute("href"), "#profile/contact");
    assert.deepEqual(await messages.evaluate((read) => read()), {
      alerts: [say("cv.changed")],
      retryOnOldCard: false,
    });
    await approve.click();
    await untilKind(page, "tailorApproved");
    const kind = "docx";
    const bytes = new Uint8Array(readFileSync(join(at, `resume.${kind}`)));
    const saved = await textOf({ kind, bytes });
    assert.ok(saved.includes(revised.ar));
    assert.equal(saved.includes(LUMEN.ar.line), false);
  } finally {
    await app.close();
  }
});

void test("a contact-only edit needs review before the new email prints", LIMIT, async () => {
  const app = await appWith("cv-contact", "en", turnsIn("en", form, [{ calls: [] }]));
  const { page } = app;
  const say = messagesOf("en");
  try {
    await importCvs(page);
    const fit = await toFitCard(page, say, { link: form, form });
    await fit.getByRole("button", { name: say("fit.tailor") }).click();
    await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
    await untilEnded(page, "ended");
    const email = "revised@example.com";
    await page.evaluate(async (address) => {
      await window.applycalm.saveContact({
        mark: (await window.applycalm.getProfile()).marks.contact,
        name: "Rana Example",
        email: address,
        headline: "",
        phone: "",
        place: "",
        notice: "",
        links: [],
        rightToWork: [],
        languages: [],
      });
    }, email);
    const approve = page.getByRole("button", { name: say("workspace.approveCv") });
    await approve.click();
    await shown(page.getByText(say("cv.changed"), { exact: true }), { timeout: STEP_MS });
    assert.equal(
      (await runsShown(page)).some((run) => run.events.some((e) => e.kind === "tailorApproved")),
      false,
    );
    await approve.click();
    await untilKind(page, "tailorApproved");
    const root = join(app.userData, "workspace", "applications");
    const [folder] = readdirSync(root);
    assert.ok(folder);
    const bytes = new Uint8Array(readFileSync(join(root, folder, "resume.pdf")));
    assert.ok((await textOf({ kind: "pdf", bytes })).includes(email));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
