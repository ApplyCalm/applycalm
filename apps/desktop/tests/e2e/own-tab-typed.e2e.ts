// A tab the person opened with the plus and typed in, in an application that left work: it stays
// while they are there, also as another application starts, and closes once they leave it (Next 1138).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts own-tab-typed
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, watchFront } from "./app.ts";
import { findTab, tabPage, untilEnded } from "./fill-steps.ts";
import { LOOKS } from "./gone-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { appWith, opensOwn, types, untilTabs } from "./new-tab-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const FORM = forms.pageUrl("greenhouse");

const goes = (page: RunningApp["page"], hash: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, hash);

/** Where the person is as another application starts: at the tab, or in another page of the app. */
const PLACES = { "the tab": undefined, "My profile": "#profile" };

for (const [place, hash] of Object.entries(PLACES))
  void test(
    `what the person typed in a tab of an archived application stays with them at ${place}, as another application starts`,
    LIMIT,
    async () => {
      // The minute of Undo is over before the page hears that the application was archived.
      const start = { APPLYCALM_UNDO_MS: "1" };
      const turn = { calls: firstTurnCalls(FORM).slice(0, 2) };
      const name = `new-tab-typed-${hash?.slice(1) ?? "there"}`;
      const { app, page, say } = await appWith(name, LOOKS[0], [turn, turn], start);
      const own = `${forms.pageUrl("person-sends")}#script=/sent/json`;
      const link = forms.pageUrl("employer");
      try {
        await send(page, say, link);
        await untilEnded(page, "ended");
        const first = shownId(page);
        await opensOwn(page, say, 2, 1);
        await types(page, say, own, "Field engineer");
        const field = tabPage(app, own).getByRole("textbox", { name: "Full name" });
        await field.click();
        await field.pressSequentially("Rana Example");
        await page.evaluate(
          (application) => window.applycalm.moveApplication({ application, status: "archived" }),
          first,
        );
        // Another tab in front, or another page of the app, is no other application.
        if (hash !== undefined) {
          await page.evaluate(() => window.applycalm.showTab(0));
          await untilTabs(page, 2, 0);
          await goes(page, hash);
        }
        // Started from elsewhere, as on a phone.
        const next = await page.evaluate(
          (to) => window.applycalm.startJob(to, { provider: "codex", model: null }),
          `${link}?job=2`,
        );
        assert.ok(next.kind === "started");
        await until("the page of the other application", () => findTab(app, `${link}?job=2`));
        await goes(page, `#workspace/${first}`);
        await untilTabs(page, 2, hash === undefined ? 1 : 0);
        assert.equal(await field.inputValue(), "Rana Example");
        // Once they go to the other application nothing waits there, so it closes.
        await goes(page, `#workspace/${next.application}`);
        await until("the close of their tab", () => (findTab(app, own) ? undefined : true));
        await untilTabs(page, 1, 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
