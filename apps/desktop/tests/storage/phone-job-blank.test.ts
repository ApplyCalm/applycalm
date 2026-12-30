import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";

void test("the phone offers a blank field only on the optional question and records the choice", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    const question = "Do you wish to identify as a veteran?";
    const options = ["Yes", "No", "Prefer not to say"];
    await workspace(askQuestion(fill, { question, optionalDemographic: true, options }));
    await workspace(askQuestion(fill, { question: "When could you start?" }));
    await workspace(endRun(fill, "ended"));
    const read = async () => phoneViewOf(workspace, await viewOf(workspace, application));
    const { questions } = await read();
    assert.deepEqual(
      questions.map((one) => one.optionalDemographic),
      [true, undefined],
    );
    assert.deepEqual(questions[0]?.options, options);
    await workspace(answerQuestion(application, { number: 1, blank: true }));
    const after = await read();
    assert.deepEqual(
      after.questions.map((one) => one.number),
      [2],
    );
    assert.ok(after.history?.some((step) => step.what === "leftBlank" && step.about === question));
  }));
