// What tab-host.ts runs for typed-sends.e2e.ts: types in the fields of forms that send something
// as they hear it.
import { personActs } from "@applycalm/browser-engine/agent-press";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn, WORKS } from "./tab-press.ts";

async function acts(tab: Tab, name: string, asked: (ref: string) => Act) {
  const answer = await takeOn(tab, name, asked);
  // What the page asks of its site is answered once what it sent before has left.
  // Electron asks a page nothing while a load of it waits, but its own frame answers.
  await tab.page.mainFrame.executeJavaScript('fetch("/links").then(() => null)');
  const held = sitesOf(tab).length;
  dropForms();
  personActs(tab.page);
  return { answer, held };
}

const types = (tab: Tab, name: string, text: string) =>
  acts(tab, name, (ref) => ({ kind: "type", ref, text }));

const tabOut = (ref: string): Act => ({ kind: "press", ref, key: "Tab" });

/** Types the last answer of a form that sends itself once that field is left, and leaves it. */
async function leaves(tab: Tab) {
  await types(tab, "Left name", "Mira Haddad");
  const typed = await types(tab, "Left town", "Orchard Lane");
  const byKey = await acts(tab, "Left town", tabOut);
  await types(tab, "Left town", "Old Mill Town");
  // This field takes no text, so the focus stays where it is.
  const stuck = await types(tab, "Stuck oven", "Rye");
  return {
    typed,
    byKey,
    stuck: "failed" in stuck.answer,
    byField: await types(tab, "Favourite loaf", "Rye"),
  };
}

/** Leaves a field typed in over a connection that ended since, and goes on over the new one. */
async function overAgain(tab: Tab) {
  await types(tab, "Left town", "New Mill Town");
  await tab.reader.close();
  const reader = pageReaderFor(tab.page);
  try {
    const again = { ...tab, reader };
    return { left: await acts(again, "Left town", tabOut), old: await sendsOld(again) };
  } finally {
    await reader.close();
  }
}

/** Leaves forms whose pages stand still or go elsewhere as they send. */
async function sendsOld(tab: Tab) {
  await types(tab, "Still name", "Mira Haddad");
  const still = await acts(tab, "Still name", tabOut);
  await types(tab, "Moving name", "Mira Haddad");
  return {
    still,
    moving: await acts(tab, "Fresh bread", (ref) => ({ kind: "check", ref, checked: true })),
  };
}

const opening = (ref: string): Act => ({ kind: "press", ref, key: "ArrowDown" });

/** Types in a drawn list whose page asks for what it offers once an arrow opens it. */
async function opens(tab: Tab) {
  const typed = await types(tab, "Mill street", "12 Mill");
  return { typed, opened: await acts(tab, "Mill street", opening) };
}

/** Types in a form whose page keeps each answer through its worker. */
async function works(tab: Tab) {
  await inPage(tab.page, WORKS);
  const first = await types(tab, "Worker's name", "Mira Haddad");
  return { first, last: await types(tab, "Worker's town", "Orchard Lane") };
}

async function typedIn(tab: Tab) {
  // No other form of the page has all it requires yet, so the first save is seen as one.
  const saves = await types(tab, "Baker's name", "Omar Farouk");
  const savesLast = await types(tab, "Baker's town", "Orchard Lane");
  const name = await types(tab, "Full name", "Mira Haddad");
  await takeOn(tab, "Shift", (ref) => ({ kind: "select", ref, option: "Dawn shift" }));
  return {
    saves,
    savesLast,
    name,
    last: await types(tab, "Email", "mira@orchard.example"),
    more: await types(tab, "Motto", "Bread and butter"),
    street: await types(tab, "Your street", "12 Mill Street"),
    // Another form of the page holds the same words.
    checks: await types(tab, "Your town", "Orchard Lane"),
    alone: await types(tab, "Your phone", "0100 555 0100"),
    drawn: await types(tab, "Why us", "I bake at dawn"),
    misses: await types(tab, "Your oven", "Stone oven"),
    first: await types(tab, "First loaf", "Rye bread"),
    next: await types(tab, "Next loaf", "Oat bread"),
    clears: await types(tab, "Next loaf", ""),
    shown: await types(tab, "Shown name", "Mira Haddad"),
    shownLast: await types(tab, "Shown town", "Orchard Lane"),
    aroundPart: await types(tab, "Part motto", "Bread and butter"),
    inPart: await types(tab, "Outer motto", "Bread and butter"),
    ticks: await types(tab, "Tick name", "Samir Khoury"),
    leaves: await leaves(tab),
    opens: await opens(tab),
    off: await types(tab, "Off phone", "0100 555 0100"),
    several: await types(tab, "Several town", "Orchard Lane"),
    short: await types(tab, "Baking years", "7"),
    looks: await types(tab, "Baking town", "Cairo"),
    unmarked: await types(tab, "Favourite loaf", "Sourdough"),
    unmarkedLast: await types(tab, "Favourite oven", "Wood fired"),
    works: await works(tab),
    again: await overAgain(tab),
  };
}

export const typedSendsOfTab = (run: Run): Promise<void> => pressesOf(run, typedIn);
