// What tab-host.ts runs for phone-forms.e2e.ts: the phone's text, sent all at once or a character
// at a time, in the search boxes and code fields of the form copies. The agent's reader stays on
// the tab, so a window that never shows takes the text as phone-windows.e2e.ts says.
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { startedOn } from "@applycalm/browser-engine/page-started";
import type { WebContents } from "electron";
import { debuggerKeys, DRAWN, middleOf, phones, scrollsTo, types } from "./tab-phone.ts";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";

/** Ends once `script` gives something in the page, and gives it. */
const until = (page: WebContents, script: string) =>
  inPage(
    page,
    `new Promise((done) => { const look = () => { const got = ${script}; got ? done(got) : setTimeout(look, 20); }; look(); })`,
  );

async function tapOn(page: WebContents, script: string): Promise<void> {
  await scrollsTo(page, script);
  await inPage(page, DRAWN);
  await phones(page, { kind: "tap", ...(await middleOf(page, script)) });
}

const one = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;

interface Search {
  readonly field: string;
  readonly text: string;
  /** What gives the list's options, as an array. */
  readonly options: string;
}

/** A tap on the search, its text, and a tap on the first option it then shows, as the phone's. */
async function picks(page: WebContents, { field, text, options }: Search) {
  await tapOn(page, field);
  await phones(page, { kind: "text", text });
  const shown = `(${options}).filter((each) => each.checkVisibility())`;
  const words = await until(
    page,
    `((all) => all.length > 0 && all.map((each) => each.textContent.trim()))(${shown})`,
  );
  await tapOn(page, `${shown}[0]`);
  await until(page, `${shown}.length === 0`);
  return { words, holds: await inPage(page, `${field}.value`) };
}

const listed = (selector: string) => `[...document.querySelectorAll(${JSON.stringify(selector)})]`;
const TOWN = `${one("town-field")}.shadowRoot`;

/** The searches of the form copies, each with what it showed and what the field then held. */
async function searchesOf({ page, reader, run }: Tab) {
  const open = (name: string) =>
    navigateTab(page, reader, new URL(name, run.page).href, { kind: "job-link" });
  await open("/greenhouse-custom");
  await tapOn(page, one("#reveal-btn"));
  const location = await picks(page, {
    field: one("#location-input"),
    text: "Lon",
    options: listed("#location-listbox [role=option]"),
  });
  await open("/any-lists");
  const town = await picks(page, {
    field: `${TOWN}.querySelector("town-input").shadowRoot.querySelector("#town")`,
    text: "المنا",
    options: `[...${TOWN}.querySelectorAll("town-option")]`,
  });
  const city = await picks(page, {
    field: one("#city"),
    text: "hill",
    options: listed("#city-list [role=option]"),
  });
  await open("/slow-lists");
  const school = await picks(page, {
    field: one("#school"),
    text: "Orch",
    options: listed("#school-list [role=option]"),
  });
  return { location, town, city, school };
}

type Sends = (page: WebContents, text: string) => Promise<unknown>;
const atOnce: Sends = types;
const oneByOne: Sends = async (page, text) => {
  for (const character of text) await types(page, character);
};
const asKeys: Sends = async (page, text) => {
  for (const key of text) {
    const upper = key.toUpperCase();
    const code = /\d/.test(key) ? `Digit${key}` : `Key${upper}`;
    await debuggerKeys(page, { key, code, windowsVirtualKeyCode: upper.charCodeAt(0), text: key });
  }
};

const byPhone: Sends = (page, text) => phones(page, { kind: "text", text });

const HELD =
  '({ whole: document.querySelector("#whole").value, byInput: [...document.querySelectorAll("#by-input input")].map((box) => box.value).join("-"), byKey: [...document.querySelectorAll("#by-key input")].map((box) => box.value).join("-"), branches: document.querySelector("#branch-list").childElementCount })';

/** What each code field and the search hold, once `sends` has sent each its text. */
async function codesBy({ page, reader, run }: Tab, sends: Sends) {
  await navigateTab(page, reader, `${run.page}?by=${sends.name}`, { kind: "job-link" });
  await inPage(
    page,
    'window.helped = 0; document.querySelector("#help").addEventListener("click", () => (helped += 1)); null',
  );
  for (const field of ["#whole", "#by-input input", "#by-key input"]) {
    await tapOn(page, one(field));
    await sends(page, "4821");
  }
  await tapOn(page, one("#branch"));
  await sends(page, "hil");
  // A tap comes to the page after all that was sent before it.
  await tapOn(page, one("#help"));
  await until(page, "helped > 0");
  return inPage(page, HELD);
}

/** Whether text with a space, which goes in with no key, counts as a form the person began. */
async function marks({ page, reader, run }: Tab): Promise<boolean> {
  await navigateTab(page, reader, `${run.page}?by=marks`, { kind: "job-link" });
  await inPage(page, `${one("#whole")}.focus(); null`);
  if (startedOn(page)) throw new Error("The form was started before any text");
  await phones(page, { kind: "text", text: " " });
  return startedOn(page);
}

async function textIn(tab: Tab) {
  return {
    atOnce: await codesBy(tab, atOnce),
    oneByOne: await codesBy(tab, oneByOne),
    asKeys: await codesBy(tab, asKeys),
    byPhone: await codesBy(tab, byPhone),
    searches: await searchesOf(tab),
    marks: await marks(tab),
  };
}

export const phoneTextOfTab = (run: Run): Promise<void> =>
  pressesOf(run, async (tab) => {
    // The reader takes the tab's debugger, which the phone's input goes through, with its first read.
    await tab.reader.snapshot();
    return textIn(tab);
  });
