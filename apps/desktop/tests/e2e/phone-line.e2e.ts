// What a phone asks for while the agent works on another application waits in the line (ARCHITECTURE
// §8). The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-line
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { untilEnded } from "./fill-steps.ts";
import { FIT_TURN, importTurn, STRENGTH } from "./fit-steps.ts";
import { firstTurnCalls, send, toldTasks } from "./job-steps.ts";
import { confirmsSite, withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const submitted = () => forms.requests.filter((request) => request.submit);

void test(
  "what a phone answers while another application works starts its turn once that one is over",
  LIMIT,
  async () => {
    const over = join(freshFolder("phone-line-over"), "over");
    const other = { calls: firstTurnCalls(`${FORM}?other`), endsWhen: over };
    const turns = [importTurn("en"), { calls: firstTurnCalls(FORM) }, other, FIT_TURN];
    const { app, say, person, folder } = await withPhone("phone-line", "en", turns);
    try {
      const { page } = app;
      const { job, waitsFor, call } = person;
      const before = submitted().length;
      await send(page, say, FORM);
      const application = await waitsFor("site");
      await untilEnded(page, "ended");
      await page.goto("applycalm://app/index.html#workspace/new");
      await send(page, say, `${FORM}?other`);
      const line = () => page.evaluate(() => window.applycalm.getLine());
      const working = await until("the other at work", async () => {
        const { running } = await line();
        return running !== null && running !== application ? running : undefined;
      });
      assert.equal(await confirmsSite(person, FORM, application), application);
      // The answer is kept at once, its turn waits, and the one at work goes on.
      const { entries, running } = await line();
      assert.deepEqual(
        [running, entries.map((one) => [one.application, one.why])],
        [working, [[application, "turn"]]],
      );
      const waiting = await job(application);
      assert.deepEqual(
        [waiting.busy, waiting.inLine, waiting.turn, waiting.retry, waiting.site],
        [true, true, null, null, null],
      );
      assert.equal((await call("tryJobAgain", { application, searchModel: null })).done, false);
      assert.equal(toldTasks(folder).length, 3);
      writeFileSync(over, "");
      await waitsFor("fit", application);
      const started = await job(application);
      assert.deepEqual([started.inLine, started.fit?.strengths], [undefined, [STRENGTH]]);
      assert.deepEqual((await line()).entries, []);
      assert.equal(submitted().length, before);
    } finally {
      writeFileSync(over, "");
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
