// What the fill turn's end-to-end tests share: the fake agent's calls on the board's form, the
// turns up to the fill, and the steps from the job link to it (Questions 14 and 15).
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
import { type RunningApp, shown, STEP_MS } from "./app.ts";
import { FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { endings, firstTurnCalls, JOB, untilKind } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { findTab, tabPage } from "./tab-page.ts";

export { findTab, tabPage };

export const SUMMARY = "Frontend engineer who builds the map renderers couriers read.";
export const TAILOR_TURN = {
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: { patches: [{ kind: "replace_summary", text: SUMMARY, cites: [1] }] },
    },
  ],
};

/** The element of `role` the latest read names `name`, or the `nth` of that role and name. */
const named = (role: string, name: string, nth = 0) => ({
  refOf: { role, name, ...(nth === 0 ? {} : { nth }) },
});
export const read = { name: "ac_browser_snapshot", arguments: {} };
const act = (action: object) => ({ name: "ac_browser_act", arguments: { action } });
/** Types `text` into the textbox the latest read names `name`. */
export const type = (name: string, text: unknown, nth = 0) =>
  act({ kind: "type", ref: named("textbox", name, nth), text });
/** Checks the radio the latest read names `name`, or the `nth` of that name, or a box of `role`. */
export const tick = (name: string, nth = 0, role = "radio") =>
  act({ kind: "check", ref: named(role, name, nth), checked: true });
export const upload = (name: string, path: string) =>
  act({ kind: "upload", ref: named("button", name), path });
/** Clicks the element the latest read names `name`, a button unless `role` says otherwise. */
export const click = (name: string, role = "button") =>
  act({ kind: "click", ref: named(role, name) });
/** Presses `key` on the textbox the latest read names `name`. */
export const press = (name: string, key: string) =>
  act({ kind: "press", ref: named("textbox", name), key });
/** Chooses `option` in the list the latest read names `name`. */
export const choose = (name: string, option: unknown) =>
  act({ kind: "select", ref: named("combobox", name), option });
/** Sends `first` and `others` at the same time, as an agent that calls several tools at once. */
export const together = (first: object, ...others: { name: string; arguments: unknown }[]) => ({
  ...first,
  alongside: others,
});
export const handoff = (reason: string, message: string) => ({
  name: "ac_handoff",
  arguments: { reason, message },
});

/** The turns from the CV import to the fill: the first turn on `form`, the fit and tailoring. */
export const turnsIn = (language: "en" | "ar", form: string, fills: readonly object[]) => [
  importTurn(language),
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  TAILOR_TURN,
  ...fills,
];

const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
/** What the agent's read of the page showed, from the tool's answer to it. */
export const treeOf = (reply: unknown) =>
  Schema.decodeUnknownSync(Read)(reply).structuredContent.tree;

/** Has the form at `form` name the test's own job, so a picture of both says one thing. */
export const namesJob = (app: RunningApp, form: string) =>
  tabPage(app, form).evaluate((role) => {
    const title = document.querySelector("h1");
    if (title !== null) title.textContent = role;
  }, JOB.role);

/** Presses Tailor and fill on the card `fit`, and approves the CV, which starts the next turn. */
export async function tailorAndApprove(page: Page, say: Say, fit: Locator) {
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
}

/** Goes from the job link `form` to the card of the tailored CV, past Tailor and fill. */
export async function toCv(page: Page, say: Say, form: string) {
  await importCvs(page);
  const fit = await toFitCard(page, say, { link: form, form });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
}

type FeedKind = Parameters<typeof untilKind>[1];

/** Approves the CV, and waits until the fill turn's feed holds an event of `until`. */
export async function approveCv(page: Page, say: Say, until: FeedKind = "filled") {
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
  await untilKind(page, until);
}

/** Goes from the job link `form` to the fill turn, until its feed holds an event of `until`. */
export async function toFill(page: Page, say: Say, form: string, until: FeedKind = "filled") {
  await toCv(page, say, form);
  await approveCv(page, say, until);
}

/** The browser pane, whose bar holds the driving mark and Take control or Hand back. */
export const browserBar = (page: Page) => page.locator('section[data-part="browser"]');

/**
 * Waits until the application's last run ended as `ending` says, such as "ended: tookControl", once
 * it has `count` runs.
 */
export async function untilEnded(page: Page, ending: string, count = 1): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const ended = async (): Promise<void> => {
    const all = await endings(page);
    if (all.length >= count && all.at(-1) === ending) return;
    if (Date.now() > deadline) throw new Error(`The last run did not end as ${ending} in time`);
    await ended();
  };
  await ended();
}

/** How many tabs of the browser pane show `address`, whichever application they are of. */
export const tabsAt = (page: Page, address: string) =>
  page
    .context()
    .browser()
    ?.contexts()
    .flatMap((each) => each.pages())
    .filter((each) => each.url() === address).length;
