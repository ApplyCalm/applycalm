// What the end-to-end tests of forks share: the turns up to an application's tailored CV and a
// second CV for its fork, and the person's steps between the two.
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { shown, STEP_MS } from "./app.ts";
import { FIT_TURN, importTurn } from "./fit-steps.ts";
import { SUMMARY, TAILOR_TURN } from "./fill-steps.ts";
import { firstTurnCalls, JOB, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

// Made-up data only (AGENTS.md, rule 8).
export const OTHER_SUMMARY = "Map engineer who writes the guides gardeners keep.";
const OTHER_TAILOR_TURN = {
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: {
        patches: [
          { kind: "replace_summary", text: OTHER_SUMMARY, cites: [1] },
          { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
        ],
      },
    },
  ],
};
export { SUMMARY };

/** The turns up to the changes of the first application, then the fork's own, then `after`. */
export const turnsWith = (language: "en" | "ar", form: string, after: readonly object[]) => [
  importTurn(language),
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  TAILOR_TURN,
  OTHER_TAILOR_TURN,
  ...after,
];

/** The name a fork of the test's job gets. */
export const FORK = `${JOB.role} (2)`;

export const sidebarRow = (page: Page, name: string) =>
  page
    .locator("[data-part=sidebar] nav")
    .getByRole("link", { name })
    .filter({
      has: page.getByText(name, { exact: true }),
    });

/** Forks the application of the sidebar row `name` by its menu, and gives the fork's id. */
export async function forks(page: Page, say: Say, name: string): Promise<string> {
  await sidebarRow(page, name).click({ button: "right" });
  await page.getByRole("option", { name: say("fork.make"), exact: true }).click();
  await shown(page.locator("[data-part=forked]"), { timeout: STEP_MS });
  return shownId(page);
}

/** Takes the CV of the fork on show back to the first application, which the page then opens. */
export async function confirmsBringBack(page: Page, say: Say): Promise<void> {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: say("fork.bringConfirm"), exact: true }).click();
  const brought = page.locator("[data-part=fork-cv]");
  await shown(brought.getByText(say("fork.brought", { name: isolated(FORK) })), {
    timeout: STEP_MS,
  });
}

/** Opens application `id` in the Workspace. */
export async function opens(page: Page, id: string): Promise<void> {
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

/** The card of the changes to the CV, the innermost section with its heading. */
export const cvCard = (page: Page, say: Say) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
    .last();

/** The strip over the message box that says what holds a fork. */
export const notice = (page: Page) => page.locator("[data-part=fork-notice]");
