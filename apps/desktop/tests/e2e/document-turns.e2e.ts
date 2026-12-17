import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, SUMMARY, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { pdf } from "./interrupted-steps.ts";
import { endings, shownId, toldData } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ASK_TURN, ANSWER } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const say = messagesOf("en");
const bytes = [...readFileSync(pdf)];
const done = "Check the completed form.";
const finish = { calls: [read, handoff("ready_to_submit", done)] };

for (const action of ["approval", "answer", "hand back"]) {
  void test(action + " waits for an earlier document", LIMIT, async () => {
    const pause = { calls: [read, handoff("sensitive_field", "Check the form first.")] };
    const first = action === "answer" ? ASK_TURN : pause;
    const turns = turnsIn("en", form, action === "approval" ? [finish] : [first, finish]);
    const app = await appWith("document-before-" + action, "en", turns);
    const { page, userData } = app;
    try {
      if (action === "approval") {
        await importCvs(page);
        const fit = await toFitCard(page, say, { link: form, form });
        await fit.getByRole("button", { name: say("fit.tailor") }).click();
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      } else {
        await toFill(page, say, form, action === "answer" ? "question" : "handoff");
      }
      await untilEnded(page, "ended");
      const saved = await page.evaluate(
        async ({ application, file, step, text }) => {
          const api = window.applycalm;
          const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
          const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
          if (step === "approval") await api.approveCv({ application, kept: [0] });
          else if (step === "answer")
            await api.answerQuestion({ application, number: 1, text, save: false });
          else await api.handBack(application);
          return sending;
        },
        { application: shownId(page), file: bytes, step: action, text: ANSWER },
      );
      assert.deepEqual(saved, { kept: true });
      await shown(page.getByText(done), { timeout: STEP_MS });
      assert.ok(toldData(userData).at(-1)?.includes("Proof.pdf"), "Fill missed the document");
    } finally {
      await app.close();
    }
  });
}

void test("Stop prevents a queued document from restarting tailoring", LIMIT, async () => {
  const wait = { calls: [{ name: "ac_profile_get", arguments: {} }], waits: true };
  const turns = [...turnsIn("en", form, []).slice(0, 3), wait, wait];
  const app = await appWith("document-stop", "en", turns);
  const { page } = app;
  try {
    await importCvs(page);
    const fit = await toFitCard(page, say, { link: form, form });
    await fit.getByRole("button", { name: say("fit.tailor") }).click();
    await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), {
      timeout: STEP_MS,
    });
    const before = await endings(page);
    assert.equal(before.at(-1), "working");
    const saved = await page.evaluate(
      async ({ application, file }) => {
        const api = window.applycalm;
        const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
        const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
        await api.stopJob(application);
        return sending;
      },
      { application: shownId(page), file: bytes },
    );
    assert.deepEqual(saved, { kept: true });
    await shown(page.locator("[data-part=feed]").getByText("Proof.pdf", { exact: true }));
    assert.deepEqual(await endings(page), [...before.slice(0, -1), "ended: byPerson"]);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
