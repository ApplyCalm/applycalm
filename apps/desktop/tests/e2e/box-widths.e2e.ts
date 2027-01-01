// The foot of an open application's message box at every width of the agent pane: Drafts, the mode
// and the agent share one row, and the page stays up while the agent's mark comes and goes.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts box-widths
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { agent, agentEdge, middle, out, wide, widthOf } from "./frame-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
const [NARROWEST, WIDEST] = [360, 520];
/** Made-up names of several lengths, so that the mark gives way at some width of the pane. */
const MODELS = ["one", "sample", "sample-one"];
const FOOT = ["stash", "step-mode", "agent-picker"];

/** The controls of the foot from the row's start to its end, and whether the agent's mark shows. */
const footFacts = (parts: readonly string[]) => {
  const boxes = parts.map((part) => {
    const box = document.querySelector(`[data-part=${part}]`)?.getBoundingClientRect();
    return box === undefined
      ? null
      : { from: box.left, to: box.right, top: box.top, end: box.bottom };
  });
  const row = document.dir === "rtl" ? boxes.toReversed() : boxes;
  const lowestTop = Math.max(...boxes.map((box) => box?.top ?? Infinity));
  const mark = document.querySelector("[data-part=agent-picker] [data-provider-mark]");
  return {
    whole: row.every((box) => box !== null && box.to > box.from),
    apart: row.every((box, at) => at === 0 || (box?.from ?? 0) >= (row[at - 1]?.to ?? 0)),
    beside: boxes.every((box) => box !== null && box.end > lowestTop),
    marked: mark !== null && mark.getClientRects().length > 0,
  };
};

/** Drags the pane from its narrowest to its widest, and says at which widths the mark showed. */
async function throughWidths(page: Page, language: "en" | "ar"): Promise<boolean[]> {
  const from = await middle(agentEdge(page));
  const start = await widthOf(agent(page));
  const marks: boolean[] = [];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let width = NARROWEST; width <= WIDEST; width += 4) {
    await page.mouse.move(from.x + out(language, width - start), from.y);
    const { marked, ...row } = await page.evaluate(footFacts, FOOT);
    assert.deepEqual(row, { whole: true, apart: true, beside: true }, `the foot at ${width} px`);
    marks.push(marked);
  }
  await page.mouse.up();
  await wide(page, "agent", WIDEST);
  return marks;
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the foot of the message box holds at every width of the pane`,
    LIMIT,
    async () => {
      const userData = freshFolder(`box-widths-${language}`);
      const turns = [{ calls: firstTurnCalls(FORM) }];
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
      const say = messagesOf(language);
      const app = await startApp(userData, { language, appearance: "light" });
      const { page } = app;
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await send(page, say, forms.pageUrl("employer"));
        await shown(page.locator("[data-part=agent-picker]"));
        await siteCard(page, say, FORM);
        const marks: boolean[] = [];
        for (const model of MODELS) {
          const pick = { application: shownId(page), model };
          await page.evaluate(async (chosen) => {
            await window.applycalm.pickJobAgent(chosen);
          }, pick);
          await shown(page.locator("[data-part=agent-picker]").getByText(model, { exact: true }));
          marks.push(...(await throughWidths(page, language)));
        }
        assert.deepEqual(new Set(marks), new Set([true, false]));
        await shown(page.locator("[data-part=agent-picker]"));
      } finally {
        await app.close();
        assert.deepEqual(errors, []);
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
