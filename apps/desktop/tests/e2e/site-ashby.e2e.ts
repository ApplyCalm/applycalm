// The site card about a form on Ashby says that Ashby saves each answer before Submit, as the
// owner chose on 2026-12-22, and the card about any other form does not. No page of Ashby's opens
// here: the card shows the address the fake harness proposes, and the person turns that site down.
// It keeps pictures of both cards in apps/desktop/dist/e2e/site-ashby.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts site-ashby
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "site-ashby",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const ON_ASHBY = "https://jobs.ashbyhq.com/orchard-lane/garden-planner-engineer/application";
const ELSEWHERE = forms.pageUrl("greenhouse");

/** Whether nothing lies over the first and the last line of `element`. */
function showsWhole(element: Element): boolean {
  const { x, width, top, bottom } = element.getBoundingClientRect();
  return [top + 1, bottom - 1].every((y) =>
    element.contains(document.elementFromPoint(x + width / 2, y)),
  );
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `in ${language} and ${appearance}, the card says an Ashby form saves answers before Submit`,
      LIMIT,
      async () => {
        const name = `${language}-${appearance}`;
        const userData = freshFolder(`site-ashby-${name}`);
        const turns = [{ calls: firstTurnCalls(ON_ASHBY) }, { calls: firstTurnCalls(ELSEWHERE) }];
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
        const app = await startApp(userData, { language, appearance });
        const say = messagesOf(language);
        try {
          const { page } = app;
          await send(page, say, LINK);
          const onAshby = await siteCard(page, say, ON_ASHBY);
          await shown(onAshby.getByText(say("site.ashby"), { exact: true }));
          await page.screenshot({ path: join(shots, `${name}-ashby.png`) });
          const smallest = { width: 960, height: 640 };
          await setPageSize(page, smallest);
          await shownWhen(
            page,
            ({ width, height }) => innerWidth === width && innerHeight === height,
            smallest,
          );
          await shown(onAshby.getByRole("button", { name: say("site.confirm") }));
          // The sentence makes the card taller, and its question must still show whole.
          const question = onAshby.getByText(say("site.question"), { exact: true });
          assert.ok(await question.evaluate(showsWhole), name);
          await onAshby.getByRole("button", { name: say("site.reject") }).click();
          // The agent looks again and asks about a form that is not on Ashby.
          const elsewhere = await siteCard(page, say, ELSEWHERE);
          assert.equal(await elsewhere.getByText(say("site.ashby"), { exact: true }).count(), 0);
          assert.equal(await page.getByText(say("site.ashby"), { exact: true }).count(), 0);
          await page.screenshot({ path: join(shots, `${name}-other.png`) });
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
