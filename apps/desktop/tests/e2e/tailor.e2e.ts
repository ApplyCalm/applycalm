// Tailoring through the real app (ARCHITECTURE §7, step 3): the person's Tailor and fill starts a
// turn that proposes changes to the CV they chose, and the changes that pass the CV engine's
// checks wait on the person. Claude chose these while the owner was away (PROGRESS, Questions 13).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, runsShown, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
/** The changes the tailoring turn keeps, each drawn from the one job both CVs show, entry 1. */
const KEPT = [
  {
    kind: "replace_summary",
    text: "Frontend engineer who builds the map renderers couriers read.",
    cites: [1],
  },
  { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
  {
    kind: "rewrite_bullet",
    entry: 1,
    bullet: 0,
    text: "Built the WebGL map renderer couriers read in 12 cities.",
    cites: [1],
  },
];
/** A change to a line the CV does not have, which the CV engine rejects. */
const REJECTED = { kind: "rewrite_bullet", entry: 1, bullet: 4, text: "Led a team.", cites: [1] };
const TAILOR_TURN = {
  calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [...KEPT, REJECTED] } }],
};
const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILOR_TURN];

void test(
  "Tailor and fill runs the tailoring turn, and the changes that pass the checks wait on the person",
  LIMIT,
  async () => {
    const app = await appWith("tailor-kept", "en", TURNS);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const card = await toFitCard(page, say, PAGES);
      await card.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await untilKind(page, "tailor");
      const events = (await runsShown(page)).flatMap((run) => run.events);
      const tailored = events.find((event) => event.kind === "tailor");
      assert.deepEqual(tailored?.kind === "tailor" ? [tailored.cv, tailored.patches] : [], [
        2,
        KEPT,
      ]);
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
