import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, SUMMARY, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { pdf } from "./interrupted-steps.ts";
import { approvalOf, endings, firstTurnCalls, shownId, startNow, toldData } from "./job-steps.ts";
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

for (const action of ["approval", "answer", "hand back", "double hand back", "retry", "provider"]) {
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
      const previous = await endings(page);
      const saved = await page.evaluate(
        async ({ application, file, step, text, approval }) => {
          const api = window.applycalm;
          const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
          const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
          if (approval) await api.approveCv(approval);
          else if (step === "answer")
            await api.answerQuestion({ application, number: 1, text, save: false });
          else if (step === "retry") await api.tryJobAgain(application);
          else if (step === "provider") await api.confirmJobProvider(application);
          else if (step === "double hand back")
            await Promise.all([api.handBack(application), api.handBack(application)]);
          else await api.handBack(application);
          return sending;
        },
        {
          application: shownId(page),
          file: bytes,
          step: action,
          text: ANSWER,
          approval: action === "approval" ? await approvalOf(page, [0]) : null,
        },
      );
      assert.deepEqual(saved, { kept: true });
      await shown(page.getByText(done), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      assert.deepEqual(await endings(page), [...previous, "ended"]);
      assert.ok(toldData(userData).at(-1)?.includes("Proof.pdf"), "Fill missed the document");
    } finally {
      await app.close();
    }
  });
}

for (const action of ["approval", "answer"]) {
  void test(
    action + " leaves the fill waiting its turn when another job starts",
    LIMIT,
    async () => {
      const work = { calls: firstTurnCalls(form).slice(0, 1), waits: true };
      const next = [work, finish];
      const turns = turnsIn("en", form, action === "approval" ? next : [ASK_TURN, ...next]);
      const app = await appWith("document-other-" + action, "en", turns);
      const { page, userData } = app;
      try {
        if (action === "approval") {
          await importCvs(page);
          const fit = await toFitCard(page, say, { link: form, form });
          await fit.getByRole("button", { name: say("fit.tailor") }).click();
          await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        } else await toFill(page, say, form, "question");
        await untilEnded(page, "ended");
        const result = await page.evaluate(
          async ({ application, file, approval, text, link }) => {
            const api = window.applycalm;
            const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
            const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
            const actionTaken = approval
              ? api.approveCv(approval)
              : api.answerQuestion({ application, number: 1, text, save: false });
            const other = await api.startJob(link, { provider: "codex", model: null });
            const [saved] = await Promise.all([sending, actionTaken]);
            const original = await api.getJob(application);
            const working =
              other.kind === "started" && (await api.getJob(other.application)).working;
            return { saved, working, ready: original.fillDue && !original.working };
          },
          {
            application: shownId(page),
            file: bytes,
            approval: action === "approval" ? await approvalOf(page, [0]) : null,
            text: ANSWER,
            link: form + "?second",
          },
        );
        assert.deepEqual(result, { saved: { kept: true }, working: true, ready: true });
        await startNow(page, say);
        await shown(page.getByText(done), { timeout: STEP_MS });
        assert.ok(toldData(userData).at(-1)?.includes("Proof.pdf"), "Fill missed the document");
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "Hand back drops the held form before a pending document and a later Stop prevents the fill",
  LIMIT,
  async () => {
    const url = forms.pageUrl("choice-posts-here");
    const pause = {
      calls: [
        read,
        choose("Start date", "March"),
        handoff("button_needs_human", "Check the form."),
      ],
    };
    const app = await appWith("held-document", "en", turnsIn("en", url, [pause, finish]));
    const { page } = app;
    const submitted = () => forms.requests.filter((request) => request.submit).length;
    const before = submitted();
    try {
      await toFill(page, say, url, "handoff");
      await untilEnded(page, "ended");
      await shown(page.getByRole("button", { name: say("feed.sendIt") }));
      const result = await page.evaluate(
        async ({ application, file }) => {
          const api = window.applycalm;
          const initial = await api.getJob(application);
          const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
          const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
          const returning = api.handBack(application);
          await api.stopJob(application);
          const during = await api.getJob(application);
          const [saved] = await Promise.all([sending, returning]);
          const settled = await api.getJob(application);
          return {
            held: initial.heldOpen.length,
            during: during.heldOpen,
            saved,
            status: settled.application.status,
            turns: settled.runs.length - initial.runs.length,
          };
        },
        { application: shownId(page), file: bytes },
      );
      assert.equal(result.held, 1);
      assert.deepEqual(result.during, []);
      assert.deepEqual(result.saved, { kept: true });
      assert.equal(result.status, "inProgress");
      assert.equal(result.turns, 0);
      await shown(page.getByText(say("feed.heldNotSent", { site: new URL(url).host })));
      assert.equal(submitted(), before);
    } finally {
      await app.close();
    }
  },
);

void test("Reload cancels Hand back while an earlier document saves", LIMIT, async () => {
  const pause = { calls: [read, handoff("sensitive_field", "Check the form first.")] };
  const app = await appWith("reload-document", "en", turnsIn("en", form, [pause, finish]));
  const { page, userData } = app;
  try {
    await toFill(page, say, form, "handoff");
    await untilEnded(page, "ended");
    const before = await endings(page);
    const result = await page.evaluate(
      async ({ application, file }) => {
        const api = window.applycalm;
        const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
        const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
        const returning = api.handBack(application);
        const activity = api.getBrowserActivity();
        await api.reload();
        const [saved, , during] = await Promise.all([sending, returning, activity]);
        return { saved, during, after: await api.getBrowserActivity() };
      },
      { application: shownId(page), file: bytes },
    );
    assert.deepEqual(result.saved, { kept: true });
    assert.equal(typeof result.during, "object", "Take control must reach the queued fill");
    assert.equal(result.after, "idle");
    const resume = page.getByRole("button", { name: say("browser.handBack") });
    await shown(resume);
    assert.deepEqual(await endings(page), before);
    await resume.click();
    await shown(page.getByText(done), { timeout: STEP_MS });
    await untilEnded(page, "ended");
    assert.deepEqual(await endings(page), [...before, "ended"]);
    assert.ok(toldData(userData).at(-1)?.includes("Proof.pdf"));
  } finally {
    await app.close();
  }
});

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
