// Two computers of the person's for the end-to-end tests: the one that holds the applications, and
// the one that opens them. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";
import {
  fakeHarnessFile,
  freshFolder,
  openSettings,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
} from "./app.ts";
import { importCvs } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { accessChoice, codeShown, HERE, press } from "./phone-steps.ts";
import type { Cues } from "./start-options.ts";

type Language = "en" | "ar";

/** What the two computers call themselves, as both are this one here: the one that holds the
 * applications, and the one that opens them. */
export const STUDIO = "Studio computer";
export const DESK = "Desk computer";
/** The first one's name as it stands inside a sentence. */
export const INSIDE = `\u2068${STUDIO}\u2069`;
/** How the first one starts, on the address of this computer. */
export const AT_HOME = { ...HERE, APPLYCALM_COMPUTER_NAME: STUDIO } as const;

interface Starts {
  readonly appearance?: "light" | "dark";
  /** The stand-in of ApplyCalm's own server, for two computers that know it. */
  readonly server?: Pick<Cues, "APPLYCALM_SERVER">;
}

/** The computer with the applications: the person's CVs are in it, and Phone access is on. */
export async function computerWith(
  name: string,
  language: Language,
  turns: readonly object[],
  { appearance = "light", server = {} }: Starts = {},
) {
  const folder = freshFolder(`${name}-there`);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const settings = { language, appearance, stepMode: "fill" } as const;
  const app = await startApp(folder, settings, { ...AT_HOME, ...server });
  const say = messagesOf(language);
  await importCvs(app.page);
  return { app, folder, say };
}

/** The computer that opens them, with nothing in it. */
export function otherOne(
  name: string,
  language: Language,
  { appearance = "light", server = {} }: Starts = {},
) {
  const folder = freshFolder(`${name}-here`);
  return startApp(folder, { language, appearance }, { APPLYCALM_COMPUTER_NAME: DESK, ...server });
}

export const part = (page: Page) => page.locator("[data-part=other-computer]");
export const dialog = (page: Page, name: string): Locator =>
  page.getByRole("dialog", { name, exact: true });

/** The code that the computer at `there` shows, as the text of its Copy code. */
async function codeOf(there: Page, say: Say, folder: string): Promise<string> {
  await openSettings(there, "phones");
  await accessChoice(there, say, "on").click();
  await codeShown(there, say, folder);
  return readFileSync(join(folder, "copied"), "utf8");
}

const digitsIn = (at: Locator) => at.locator("[data-part=phone-digits]").textContent();

/** Opens the dialog that takes the other computer's code. */
export async function entersCode(here: Page, say: Say): Promise<Locator> {
  await openSettings(here, "phones");
  await press(here, say("settings.computer.enter"));
  const asks = dialog(here, say("other.add"));
  await shown(asks);
  return asks;
}

/** The person adds the computer at `there` to the one at `here`, and compares the digits. */
export async function adds(here: Page, there: Page, say: Say, folder: string): Promise<void> {
  const code = await codeOf(there, say, folder);
  const asks = await entersCode(here, say);
  const field = asks.getByRole("textbox", { name: say("settings.computer.code") });
  // Half of the code is no code.
  await field.fill(code.slice(0, code.length / 2));
  await press(here, say("settings.computer.connect"));
  await shown(asks.getByText(say("settings.computer.notCode")));
  await field.fill(code);
  await press(here, say("settings.computer.connect"));
  const waits = dialog(here, say("settings.computer.allow"));
  await shown(waits);
  const question = dialog(there, say("settings.phones.ask"));
  await shown(question.getByText(DESK, { exact: true }));
  const digits = await digitsIn(question);
  assert.match(digits ?? "", /^\P{Nd}*(\p{Nd}\P{Nd}*){6}$/u);
  assert.equal(await digitsIn(waits), digits);
  await press(there, say("settings.phones.allow"));
  await shown(here.getByText(say("settings.computer.doneHelp")));
}

/** Two computers of the person's, with the texts both show. */
export interface Both {
  /** The page of the computer that opens the applications, and the app that holds them. */
  readonly page: Page;
  readonly home: RunningApp;
  readonly say: Say;
}

/** The person starts an application with the link `form` there. Gives its row on this computer,
 * which says that it asks about the site. */
export async function starts({ page, home, say }: Both, form: string): Promise<Locator> {
  await home.page.goto("applycalm://app/index.html#workspace/new");
  await send(home.page, say, form);
  const row = part(page)
    .locator("li[data-application]")
    .filter({ hasText: say("waiting.site") });
  await shown(row, { timeout: STEP_MS });
  return row;
}
