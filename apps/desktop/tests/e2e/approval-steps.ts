// What the end-to-end tests of the permission card share: an app whose scripted Codex asks before
// it acts, the card that waits, and its pictures in dist/e2e/approvals. Made-up data only.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FakeAsk } from "@applycalm/harness-bridge/fake-asks";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, setPageSize, shown, startApp, STEP_MS } from "./app.ts";
import { read, toFill, turnsIn } from "./fill-steps.ts";
import { assertFromStart, attachmentShot, FIT_TURN, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, runsShown, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

/** The forms of `askedApp`, which starts them, as most suites have forms of their own. */
let forms: ReturnType<typeof startFormServer> | undefined;
export const closeForms = async () => (await forms)?.close();

export const PICTURES = fileURLToPath(new URL("../../dist/e2e/approvals", import.meta.url));
mkdirSync(PICTURES, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };

interface Start {
  readonly language?: "en" | "ar";
  readonly appearance?: "light" | "dark";
  readonly ownSetup?: boolean;
  /** Claude Code asks, with its own setup on, in place of Codex. */
  readonly claude?: true;
  /** The launch arguments the person typed for Codex. */
  readonly args?: string;
  /** The main process the app starts with, in place of its own. */
  readonly main?: string;
  /** The turn that fills asks, once it read the form. The one that compares the CVs has no tab. */
  readonly atForm?: true;
}

const CLAUDE = { ownSetupTools: ["claude"], cliModel: "claude/opus" } as const;

/** The app with `asks` made on the turn after the site, or `atForm`, and the site confirmed. */
export async function askedApp(name: string, asks: readonly FakeAsk[], start: Start = {}) {
  const { language = "en", appearance = "light", args, main, claude } = start;
  const { ownSetup = claude === undefined, atForm } = start;
  const userData = freshFolder(name);
  forms ??= startFormServer();
  const { pageUrl } = await forms;
  const form = pageUrl("greenhouse");
  const later = asks.map((ask) => ({ ...ask, afterCalls: true }));
  const turns = atForm
    ? turnsIn(language, form, [{ calls: [read], asks: later }])
    : [IMPORT_TURN, { calls: firstTurnCalls(form) }, { ...FIT_TURN, asks }];
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const typed = args === undefined ? {} : { tools: { codex: { args } } };
  const theirs = claude ? CLAUDE : {};
  const options = { language, appearance, ownSetup, ...typed, ...theirs };
  const app = await startApp(userData, options, main === undefined ? {} : { main });
  const say = messagesOf(language);
  try {
    if (atForm) await toFill(app.page, say, form, "approval");
    else {
      await importCvs(app.page);
      await send(app.page, say, pageUrl("employer"));
      const site = await siteCard(app.page, say, form);
      await site.getByRole("button", { name: say("site.confirm") }).click();
    }
  } catch (error) {
    await app.close();
    throw error;
  }
  return { ...app, say, userData, options };
}

export const cardOf = (page: Page) => page.locator('[data-part="approval"]');

/** The card that asks `title`, once the page shows it. */
export async function asking(page: Page, title: string): Promise<Locator> {
  const card = cardOf(page).filter({ hasText: title });
  await shown(card.getByRole("heading", { name: title }), { timeout: STEP_MS });
  assert.equal(await cardOf(page).count(), 1);
  return card;
}

/** Waits until the card's button `name` is on, and leaves the feed where it stands. */
export const on = (card: Locator, name: string) =>
  shown(card.getByRole("button", { name, exact: true, disabled: false }));

export const press = (card: Locator, name: string) =>
  card.getByRole("button", { name, exact: true }).click();

/** Stops the page's clock, which then moves only as the test drives it. */
export async function stopClock(page: Page) {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
}

/** Fails unless `button` is off for all of a card's first second. It comes on with the next one. */
export async function assertOffAtFirst(page: Page, button: Locator) {
  assert.equal(await button.isDisabled(), true, "an answer was there before anyone could read");
  await page.clock.runFor(999);
  assert.equal(await button.isDisabled(), true, "an answer came too soon");
  await page.clock.runFor(1000);
}

/** How each request of the application the page shows was kept and ended. */
export const keptAnswers = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : []));

/** How far the last line of a box that scrolls is out of sight. */
export const belowIn = (box: Locator) =>
  box.evaluate((area) => area.scrollHeight - area.scrollTop - area.clientHeight);

export interface Look {
  readonly language: "en" | "ar";
  readonly appearance: "light" | "dark";
}
/** Takes a card's picture. One the person pressed in has left its start. */
export type Shot = (name: string, pressed?: "pressed") => Promise<void>;

/** Fails unless the person can scroll the feed to the card's last button. */
async function assertReach(card: Locator) {
  const button = card.getByRole("button").last();
  await button.evaluate((element) => element.scrollIntoView({ block: "nearest" }));
  const reached = await button.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    const pane = element.closest('[data-part="feed"]')?.getBoundingClientRect();
    return pane !== undefined && top >= pane.top - 1 && bottom <= pane.bottom + 1;
  });
  assert.ok(reached, "the buttons are out of reach");
}

/** Takes the card's picture in a wide and a narrow window. */
export const shotsOf =
  (page: Page, { language, appearance }: Look): Shot =>
  async (name, pressed) => {
    const start = join(PICTURES, `${name}-${language}-${appearance}`);
    const card = cardOf(page).last();
    for (const [size, file] of [
      [WIDE, `${start}.png`],
      [NARROW, `${start}-narrow.png`],
    ] as const) {
      await setPageSize(page, size);
      await shown(card);
      if (pressed === undefined) await assertFromStart(card);
      await attachmentShot(page, file);
    }
    // Last, as the feed follows its end again once the person is there.
    await assertReach(card);
    await setPageSize(page, WIDE);
  };
