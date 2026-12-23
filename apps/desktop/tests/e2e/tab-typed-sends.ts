// What tab-host.ts runs for typed-sends.e2e.ts: types in the fields of forms that send something
// as they hear it.
import { personActs } from "@applycalm/browser-engine/agent-press";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn, WORKS } from "./tab-press.ts";

async function acts(tab: Tab, name: string, asked: (ref: string) => Act) {
  const answer = await takeOn(tab, name, asked);
  // What the page asks of its site is answered once what it sent before has left.
  await inPage(tab.page, 'fetch("/links").then(() => null)');
  const held = sitesOf(tab).length;
  dropForms();
  personActs(tab.page);
  return { answer, held };
}

const types = (tab: Tab, name: string, text: string) =>
  acts(tab, name, (ref) => ({ kind: "type", ref, text }));

/** Types the last answer of a form that sends itself once that field is left, and leaves it. */
async function leaves(tab: Tab) {
  await types(tab, "Left name", "Mira Haddad");
  const typed = await types(tab, "Left town", "Orchard Lane");
  const byKey = await acts(tab, "Left town", (ref) => ({ kind: "press", ref, key: "Tab" }));
  await types(tab, "Left town", "Old Mill Town");
  return { typed, byKey, byField: await types(tab, "Favourite loaf", "Rye") };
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
    unmarked: await types(tab, "Favourite loaf", "Sourdough"),
    unmarkedLast: await types(tab, "Favourite oven", "Wood fired"),
    works: await works(tab),
  };
}

export const typedSendsOfTab = (run: Run): Promise<void> => pressesOf(run, typedIn);
