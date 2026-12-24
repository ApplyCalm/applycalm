// A person approves their own CV file from a scripted phone the desktop allowed, and the form gets
// that file as they gave it (ARCHITECTURE §8). The AI is the scripted stand-in. Made-up data only
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-own-cv
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read as readPage, tabPage, turnsIn, untilEnded, upload } from "./fill-steps.ts";
import { send } from "./job-steps.ts";
import { approves, confirmsSite, readsChanges, withPhone } from "./phone-person.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
// The file fit-steps.ts imports both CVs from.
const GIVEN = readFileSync(
  join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures/cv.pdf"),
);
const submitted = () => forms.requests.filter((request) => request.submit);

void test(
  "a phone approves the person's own CV file by its name, and the form holds that file",
  LIMIT,
  async () => {
    const done = "I attached your CV. Read the form, then submit.";
    const fill = {
      calls: [
        readPage,
        upload("Resume/CV *", "original/support.pdf"),
        handoff("ready_to_submit", done),
      ],
    };
    // The turn that reads the comment works until the phone stops it.
    const turns = turnsIn("en", FORM, [{ calls: [], waits: true }, fill]);
    const { app, say, person } = await withPhone("phone-own-file", "en", turns);
    try {
      const { page } = app;
      const { call, waitsFor, job } = person;
      await send(page, say, FORM);
      const application = await confirmsSite(person, FORM);
      const { revision } = await readsChanges(person, application);
      const approval = { application, kept: [], revision, own: true };
      await untilEnded(page, "ended");
      const comments = [{ index: 0, text: "Shorter" }];
      const asked = await call("askCvChanges", { application, revision, comments, dropped: [] });
      assert.equal(asked.done && asked.value, true);
      assert.equal(await approves(person, approval), "agentAtWork");
      const working = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(working, { timeout: STEP_MS });
      const { turn } = await job(application);
      assert.equal((await call("stopJob", { application, turnId: turn })).done, true);
      await shown(page.getByRole("button", { name: say("workspace.approveCv") }), {
        timeout: STEP_MS,
      });
      assert.equal(await approves(person, approval), true);
      await waitsFor("ready");
      const { cvSaved, ownSent } = await job(application);
      assert.deepEqual([cvSaved, ownSent], [true, "support.pdf"]);
      const held = await tabPage(app, FORM)
        .locator("#resume")
        .evaluate(async (input) => {
          const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
          return file && { name: file.name, bytes: [...new Uint8Array(await file.arrayBuffer())] };
        });
      assert.deepEqual(held, { name: "support.pdf", bytes: [...GIVEN] });
      // What was approved waits no more, on this phone or another.
      assert.equal(await approves(person, approval), "notWaiting");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
