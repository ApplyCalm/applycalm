// An Electron main of its own for score.ts, never shown. It opens one saved form in a tab as the
// app does, fills its required fields and writes the score. Every host leads to the saved server.
import type { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { app, BrowserWindow, type WebContents } from "electron";
import type { FieldScore, FillScope } from "./fill.ts";
import type { AnyFill } from "./fill-any.ts";
import { parsePerson, personPressIn, type PersonPress } from "./person.ts";

const fail = (cause: unknown): void => {
  console.error(cause);
  app.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

function setting(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`score-host needs ${name}`);
  return value;
}

if (process.platform === "darwin") app.setActivationPolicy("accessory");
const [address, result] = [setting("APPLYCALM_FORM"), setting("APPLYCALM_RESULT")];
app.setPath("userData", join(dirname(result), "user-data"));
app.commandLine.appendSwitch(
  "host-resolver-rules",
  `MAP * 127.0.0.1:${setting("APPLYCALM_SAVED_PORT")}`,
);
// The saved server's certificate is made up for the run, and no other server can be reached.
app.commandLine.appendSwitch("ignore-certificate-errors");

// Electron draws a page's alert on the owner's screen, and the page stands still until a press.
// Its own event for that is the one way to answer it here, as the relay holds the tab's debugger.
app.on("web-contents-created", (_event, page) => {
  const events: EventEmitter = page;
  events.removeAllListeners("-run-dialog");
  events.on("-run-dialog", (box: unknown, answer: (pressed: boolean, words: string) => void) => {
    console.log("The page opened a box, answered with Cancel", box);
    answer(false, "");
  });
});

const person = parsePerson(setting("APPLYCALM_PERSON"));
const SIZE = { width: 1000, height: 800 };

/** Fills the form `scope` shows. Only Greenhouse gives a form's questions by GET. */
async function fill(scope: FillScope, press: PersonPress): Promise<AnyFill> {
  if (process.env["APPLYCALM_WAY"] === "any")
    return (await import("./fill-any.ts")).fillAny({ ...scope, person, press });
  return { scores: await fillKnown(scope) };
}

async function fillKnown(scope: FillScope): Promise<readonly FieldScore[]> {
  const questions = process.env["APPLYCALM_QUESTIONS"];
  if (new URL(address).host === "jobs.ashbyhq.com")
    return (await import("./fill-ashby.ts")).fillAshby(scope);
  if (questions === undefined) return (await import("./fill-lever.ts")).fillLever(scope);
  const { attachCv, fillRequired } = await import("./fill.ts");
  const { optionsOf, parseQuestions } = await import("./answers.ts");
  const options = optionsOf(parseQuestions(readFileSync(questions, "utf8")));
  return [await attachCv(scope), ...(await fillRequired(scope, options))];
}

/** Lets the tab read each frame's page, as every host leads to the saved server of this computer. */
async function allowFrames(page: WebContents): Promise<void> {
  const { allowLocalSites } = await import("@applycalm/browser-engine/guard/public");
  const origins = new Set([new URL(address).origin]);
  allowLocalSites([...origins]);
  page.on("did-start-navigation", ({ url }) => {
    if (!URL.canParse(url)) return;
    origins.add(new URL(url).origin);
    allowLocalSites([...origins]);
  });
}

// How long a page may take to ask for the last of its files before its picture is taken.
const QUIET_MS = 30_000;

/** Writes what the agent reads of the page, and a picture of all of it, as `name`. */
async function keep(reader: PageReader, name: string): Promise<void> {
  const { treeOf } = await import("./fill.ts");
  writeFileSync(join(dirname(result), `${name}.txt`), await treeOf(reader));
  const picture = await reader.inRead((tab) =>
    tab.screenshot({ fullPage: true, animations: "disabled" }),
  );
  if (picture !== undefined) writeFileSync(join(dirname(result), `${name}.png`), picture);
}

/**
 * Waits until the page shows something a person can use. A page whose scripts take long to start
 * asks for nothing meanwhile, so a quiet network alone says too little.
 */
async function drawn(reader: PageReader): Promise<boolean> {
  // The tab is given to nobody before its first read.
  await (await import("./fill.ts")).treeOf(reader);
  const usable = await reader.inRead((tab) =>
    tab
      .getByRole("textbox")
      .or(tab.getByRole("combobox"))
      .or(tab.getByRole("radio"))
      .or(tab.getByRole("checkbox"))
      .or(tab.getByRole("button"))
      .or(tab.getByRole("link"))
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: QUIET_MS })
      .then(
        () => true,
        // The caller says so, and the page is kept as it is by then.
        () => false,
      ),
  );
  return usable === true;
}

/** Lets the page ask for all it needs, and keeps what it shows with nothing filled. */
async function look(reader: PageReader): Promise<void> {
  if (!(await drawn(reader))) console.log("The page showed nothing to use");
  const quiet = await reader.inRead((tab) =>
    tab.waitForLoadState("networkidle", { timeout: QUIET_MS }).then(
      () => true,
      // A page that never stops asking is kept as it is by then.
      () => false,
    ),
  );
  if (quiet !== true) console.log("The page still asked for files when its picture was taken");
  await keep(reader, "page");
}

async function score(): Promise<void> {
  const { openTab } = await import("@applycalm/browser-engine/tab");
  const { navigateTab } = await import("@applycalm/browser-engine/navigate");
  const { pageReaderFor } = await import("@applycalm/browser-engine/snapshot");
  const folder = join(dirname(result), "application");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  await allowFrames(page);
  const reader = pageReaderFor(page);
  const moved = await navigateTab(page, reader, address, { kind: "job-link" });
  if (!("opened" in moved)) throw new Error(`The form did not open: ${JSON.stringify(moved)}`);
  if (process.env["APPLYCALM_WAY"] !== "known") await look(reader);
  const press = personPressIn(page, reader);
  for (const name of person.opens) {
    await press(name);
    await look(reader);
  }
  if (process.env["APPLYCALM_WAY"] !== "look") {
    writeFileSync(result, JSON.stringify(await fill({ reader, folder, address }, press)));
    await keep(reader, "filled");
  }
  await reader.close();
  window.destroy();
}

void app
  .whenReady()
  .then(score)
  .then(() => app.exit(0), fail);
