// What a phone gets of a government job portal the person fills by hand, after they changed their
// word on the site. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { preparePack } from "@applycalm/core/pack";
import { changePortalAnswer, handOffPortal } from "@applycalm/core/portal";
import { askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { NO_TAB, viewOf } from "./phone-view.ts";

void test("a phone sees the pack ready again once the person goes back to filling the portal by hand", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const seen = async () => phoneJob(workspace, await viewOf(workspace, application), NO_TAB);
    const domain = new URL(ORCHARD).hostname;
    const change = async (confirmed: boolean) => {
      const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
      const asked = events.findLast((event) => event.kind === "site")?.at ?? "";
      await workspace(changePortalAnswer(application, { domain, asked, confirmed }));
    };
    const meets = async () => {
      const run = await workspace(startRun(application, "codex"));
      await workspace(handOffPortal(run, "Sign in with your national account."));
      return run;
    };
    const met = await meets();
    await workspace(askQuestion(met, { question: "Where will you work?" }));
    await workspace(endRun(met, "ended"));
    await workspace(answerCard(application, { domain, confirmed: false }));
    const pack = await workspace(startRun(application, "codex"));
    await workspace(preparePack(folder, pack, { answers: [], note: "Attach your CV." }));
    await workspace(endRun(pack, "ended"));
    assert.deepEqual([(await seen()).waits, (await seen()).questions], ["ready", []]);
    await change(true);
    await workspace(endRun(await meets(), "ended"));
    assert.notEqual((await seen()).waits, "ready");
    await change(false);
    const last = await seen();
    assert.deepEqual([last.waits, last.questions, last.site], ["ready", [], null]);
  }));
