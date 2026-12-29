// What tab-host.ts runs for file-buttons.e2e.ts: uploads a CV to each button of a page that makes
// its file field only once the button is pressed.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { noteSocket, personActs } from "@applycalm/browser-engine/agent-press";
import type { ActScope } from "@applycalm/browser-engine/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn } from "./tab-press.ts";

const TAKING = ["Dateien hochladen", "Upload CV", "Attach file", "Choose file", "Upload documents"];
const REFUSING = [
  "Upload letter",
  "Add attachment",
  "Attach resume",
  "Browse files",
  "Upload portfolio",
  "Select a file",
  "Upload transcript",
];

/** What came of an upload to the button `name`, what its page got, and what waits for the person. */
async function uploaded(tab: Tab, name: string, more: Partial<ActScope> = {}) {
  const answer = await takeOn(tab, name, (ref) => ({ kind: "upload", ref, path: "cv.pdf" }), more);
  // What the page asks of its site is answered once what it sent before has left.
  await inPage(tab.page, 'fetch("/links").then(() => null)');
  const seen = {
    answer,
    got: await inPage(tab.page, "window.got.splice(0)"),
    pressed: await inPage(tab.page, "window.pressed.splice(0).length"),
    held: sitesOf(tab).length,
  };
  dropForms();
  personActs(tab.page);
  return seen;
}

/** An upload whose tab the person takes once the page has opened its field. */
async function taken(tab: Tab) {
  let opened = false;
  tab.page.debugger.on("message", (_event, method) => {
    opened ||= method === "Page.fileChooserOpened";
  });
  const mayDrive = () => {
    if (opened) throw new PersonsTab();
  };
  return uploaded(tab, "Upload certificate", { mayDrive });
}

async function eachIn(tab: Tab, names: readonly string[]) {
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4 made-up CV");
  const uploads: Record<string, unknown> = {};
  for (const name of names) uploads[name] = await uploaded(tab, name);
  return uploads;
}

async function refusedIn(tab: Tab) {
  const uploads = await eachIn(tab, REFUSING);
  const persons = await taken(tab);
  const away = await uploaded(tab, "Upload CV", { confirmedSites: [] });
  noteSocket(tab.page, "wss://orchard-lane.example/live");
  return { uploads, persons, away, bySocket: await uploaded(tab, "Upload CV") };
}

export const fileButtonsOfTab = (run: Run): Promise<void> =>
  pressesOf(run, (tab) => eachIn(tab, TAKING));
export const otherButtonsOfTab = (run: Run): Promise<void> => pressesOf(run, refusedIn);
