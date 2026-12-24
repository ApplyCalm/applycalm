// A scripted phone picks another CV and another language, comments on a change, stops the agent and
// sends the comments again (ARCHITECTURE §8). An approval that comes while the agent works, for the
// changes before, or after the computer's own does nothing. The AI is the scripted stand-in.
// Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-cv-changes
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, SUMMARY, turnsIn } from "./fill-steps.ts";
import { send, toldData } from "./job-steps.ts";
import { approves, confirmsSite, type Person, withPhone } from "./phone-person.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const LINE = "Built the WebGL map renderer couriers read in 12 cities.";
const WORDS = {
  en: { comment: "Shorter, please.", revised: "Frontend engineer who builds map renderers." },
  ar: { comment: "أقصر من فضلك.", revised: "مهندسة واجهات تبني محركات الخرائط." },
};
const proposing = (summary: string, more: readonly object[] = []) => ({
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: {
        patches: [{ kind: "replace_summary", text: summary, cites: [1] }, ...more],
      },
    },
  ],
});
const REWRITTEN = { kind: "rewrite_bullet", entry: 1, bullet: 0, text: LINE, cites: [1] };

/** Picks the CV the agent did not propose and French, and gives the changes to that CV. */
async function picksOther({ call, waitsFor, job }: Person, application: string) {
  await waitsFor("fit");
  const { fit } = await job(application);
  const other = fit?.cvs.find(({ id }) => id !== fit.proposed);
  assert.ok(other !== undefined);
  const choice = { application, cv: other.id, language: "fr" };
  assert.equal((await call("chooseCv", choice)).done, true);
  await waitsFor("cvChanges");
  return { chosen: other.name, changes: await changesOf(job, application) };
}

async function changesOf(job: Person["job"], application: string) {
  const { cvChanges } = await job(application);
  assert.ok(cvChanges !== null);
  return cvChanges;
}

/** Turns every change on. Switches of other changes than the ones that wait move nothing. */
async function turnsAllOn({ call, job }: Person, application: string) {
  const { revision } = await changesOf(job, application);
  const other = { application, revision: "0".repeat(64), dropped: [0, 1] };
  const late = await call("keepCvSwitches", other);
  assert.equal(late.done && late.value, "changed");
  assert.deepEqual((await changesOf(job, application)).off, [1]);
  assert.equal((await call("keepCvSwitches", { application, revision, dropped: [] })).done, true);
  assert.deepEqual((await changesOf(job, application)).off, []);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a phone's comments bring new changes, and a late approval approves nothing`,
    LIMIT,
    async () => {
      const { comment, revised } = WORDS[language];
      const turns = [
        ...turnsIn(language, FORM, []).slice(0, -1),
        proposing(SUMMARY, [REWRITTEN]),
        // The turn that reads the comments works until the person stops it.
        { calls: [], waits: true },
        proposing(revised),
        { calls: [read, handoff("ready_to_submit", "Read the form, then submit.")] },
      ];
      const name = `phone-comments-${language}`;
      const { app, say, person, folder } = await withPhone(name, language, turns);
      const { page } = app;
      const { call, waitsFor, job } = person;
      try {
        await send(page, say, FORM);
        const application = await confirmsSite(person, FORM);
        const { chosen, changes } = await picksOther(person, application);
        const { history } = await job(application);
        assert.ok(history?.some(({ what, about }) => what === "choseCv" && about === chosen));
        const view = await page.evaluate((id) => window.applycalm.getJob(id), application);
        assert.equal(view.language, "fr");
        const { revision } = changes;
        const comments = [{ index: 0, text: comment }];
        const asked = await call("askCvChanges", { application, revision, comments, dropped: [1] });
        assert.equal(asked.done && asked.value, true);
        const early = { application, revision, kept: [0], own: false };
        assert.equal(await approves(person, early), "agentAtWork");
        const working = await job(application);
        assert.deepEqual([working.cvChanges?.asked, working.cvChanges?.off], [true, [1]]);

        // Stopped, the changes wait again and the person turns the dropped one on.
        await call("stopJob", { application, turnId: working.turn });
        await waitsFor("cvChanges");
        assert.deepEqual((await changesOf(job, application)).comments, comments);
        await turnsAllOn(person, application);
        const again = {
          application,
          searchModel: (await job(application)).retry?.searchModel ?? null,
        };
        assert.equal((await call("tryJobAgain", again)).done, true);
        await shown(page.getByText(revised), { timeout: STEP_MS });
        assert.ok(
          toldData(folder)
            .at(-1)
            ?.includes(`"comment":${JSON.stringify(comment)}`),
        );
        const now = await changesOf(job, application);
        assert.deepEqual([now.asked, now.proposal], [undefined, (changes.proposal ?? 0) + 1]);
        assert.equal(await approves(person, early), "changed");

        // The person at the computer approves before the phone does.
        await page.getByRole("button", { name: say("workspace.approveCv") }).click();
        await waitsFor("ready");
        const late = { ...early, revision: now.revision };
        assert.equal(await approves(person, late), "notWaiting");
        assert.equal((await job(application)).cvSaved, true);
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
