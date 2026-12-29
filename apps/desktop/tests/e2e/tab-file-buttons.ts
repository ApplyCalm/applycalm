// What tab-host.ts runs for file-buttons.e2e.ts: uploads a CV to each button of a page that makes
// its file field only once the button is pressed.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { noteSocket, personActs, pressSettled } from "@applycalm/browser-engine/agent-press";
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
  "Lebenslauf hochladen",
  "Upload your CV",
  "Upload CV and Easy Apply",
  "Upload my CV",
  "Upload photo",
  "Choose a file",
  "Upload a document",
];

/** What came of an upload to the button `name`, what its page got, and what waits for the person. */
async function uploaded(tab: Tab, name: string, more: Partial<ActScope> = {}, path = "cv.pdf") {
  const answer = await takeOn(tab, name, (ref) => ({ kind: "upload", ref, path }), more);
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

/** An upload to `name` whose tab the person takes once its page opened a field and `now` holds. */
async function taken(tab: Tab, name: string, now: () => boolean) {
  let opened = false;
  tab.page.debugger.on("message", (_event, method) => {
    opened ||= method === "Page.fileChooserOpened";
  });
  const mayDrive = () => {
    if (opened && now()) throw new PersonsTab();
  };
  return uploaded(tab, name, { mayDrive });
}

async function eachIn(tab: Tab, names: readonly string[]) {
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4 made-up CV");
  const uploads: Record<string, unknown> = {};
  for (const name of names) uploads[name] = await uploaded(tab, name);
  return uploads;
}

async function refusedIn(tab: Tab) {
  const uploads = await eachIn(tab, REFUSING);
  writeFileSync(join(dirname(tab.run.result), "cv.docx"), "a made-up Word file");
  const word = await uploaded(tab, "Add document", {}, "cv.docx");
  const thenPdf = await uploaded(tab, "Add document");
  const persons = await taken(tab, "Upload certificate", () => true);
  // The moment the press is over, before the field it opened is read.
  const later = await taken(tab, "Attach resume", () => pressSettled(tab.page, Date.now()));
  const away = await uploaded(tab, "Upload CV", { confirmedSites: [] });
  noteSocket(tab.page, "wss://orchard-lane.example/live");
  return {
    uploads,
    word,
    thenPdf,
    persons,
    later,
    away,
    bySocket: await uploaded(tab, "Upload CV"),
  };
}

export const fileButtonsOfTab = (run: Run): Promise<void> =>
  pressesOf(run, (tab) => eachIn(tab, TAKING));
export const otherButtonsOfTab = (run: Run): Promise<void> => pressesOf(run, refusedIn);
