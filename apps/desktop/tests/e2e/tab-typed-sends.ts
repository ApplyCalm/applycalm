// What tab-host.ts runs for typed-sends.e2e.ts: types in the fields of forms that send something
// as they hear it. Each run opens the page anew, as all of it in one takes longer than a test may.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ActScope } from "@applycalm/browser-engine/act";
import { answerOver, personActs } from "@applycalm/browser-engine/agent-press";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { agentActsOn } from "@applycalm/browser-engine/presses";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn, WORKS } from "./tab-press.ts";

/** How many of the sends of `tab` wait now. None of them does after this. */
async function heldBy(tab: Tab) {
  // What the page asks of its site is answered once what it sent before has left.
  // Electron asks a page nothing while a load of it waits, but its own frame answers.
  await tab.page.mainFrame.executeJavaScript('fetch("/links").then(() => null)');
  const held = sitesOf(tab).length;
  dropForms();
  personActs(tab.page);
  return held;
}

async function acts(
  tab: Tab,
  name: string,
  asked: (ref: string) => Act,
  more: Partial<ActScope> = {},
) {
  const answer = await takeOn(tab, name, asked, more);
  return { answer, held: await heldBy(tab) };
}

const types = (tab: Tab, name: string, text: string) =>
  acts(tab, name, (ref) => ({ kind: "type", ref, text }));

/** Types in both fields of a form that sends nothing for the first, and gives what the last did. */
async function typesBoth(tab: Tab, [first, last]: readonly [string, string]) {
  await types(tab, first, "Mira Haddad");
  return types(tab, last, "Orchard Lane");
}

const tabOut = (ref: string): Act => ({ kind: "press", ref, key: "Tab" });

/** Types the last answer of a form that sends itself once that field is left, and leaves it. */
async function leaves(tab: Tab) {
  await types(tab, "Left name", "Mira Haddad");
  const typed = await types(tab, "Left town", "Orchard Lane");
  const byKey = await acts(tab, "Left town", tabOut);
  await types(tab, "Left town", "Old Mill Town");
  // This field takes no text, so the focus stays where it is.
  const stuck = await types(tab, "Stuck oven", "Dusk shift");
  const byField = await types(tab, "Favourite loaf", "Rye");
  await types(tab, "Left town", "Far Mill Town");
  // This one may open once it has the focus, so the field before it is left.
  const shut = await types(tab, "Oven day", "Monday");
  return {
    typed,
    byKey,
    stuck: "failed" in stuck.answer,
    byField,
    shut,
    shutAlone: await types(tab, "Oven day", "Monday"),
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
  // The form typed in last misses an answer. Beside a whole one this one's save would wait, as
  // `savesLast` does.
  await types(tab, "Quiet tray name", "Mira Haddad");
  const first = await types(tab, "Worker's name", "Mira Haddad");
  return { first, last: await types(tab, "Worker's town", "Orchard Lane") };
}

const ticks = (tab: Tab, name: string, more: Partial<ActScope> = {}) =>
  acts(tab, name, checks, more);

/** Types in forms whose pages hear of an answer once its field is left, and answers what is next. */
async function leftByAnswer(tab: Tab) {
  await types(tab, "Tray name", "Mira Haddad");
  const tick = await ticks(tab, "Tray agreed");
  // Another form of the page goes to the address that took the answer just typed.
  const other = await ticks(tab, "Roof agreed");
  await types(tab, "Basket name", "Mira Haddad");
  const drawn = await ticks(tab, "Basket agreed");
  await types(tab, "Shelf name", "Mira Haddad");
  const pick = await acts(tab, "Shelf shift", (ref) => ({
    kind: "select",
    ref,
    option: "Dusk shift",
  }));
  await types(tab, "Table name", "Mira Haddad");
  const press = await ticks(tab, "Yes");
  await types(tab, "Lane name", "Mira Haddad");
  const slide = await types(tab, "Lane years", "8");
  await types(tab, "Scale town", "Orchard Lane");
  const all = await ticks(tab, "Scale agreed");
  await types(tab, "Cake name", "Mira Haddad");
  const turns = await ticks(tab, "Cake agreed");
  return { tick, other, drawn, pick, press, slide, all, turns };
}

/** Answers what is next in forms that send all they hold, each where it kept an answer typed. */
async function leftForWhole(tab: Tab) {
  await types(tab, "Kitchen name", "Mira Haddad");
  const kept = await ticks(tab, "Kitchen agreed");
  await types(tab, "Kitchen years", "7");
  const climbs = await acts(tab, "Kitchen years", (ref) => ({
    kind: "press",
    ref,
    key: "ArrowUp",
  }));
  await types(tab, "Counter name", "Ali");
  const whispers = await ticks(tab, "Counter agreed");
  await types(tab, "Seed name", "Mira Haddad");
  return { kept, climbs, whispers, only: await ticks(tab, "Seed news") };
}

/** Leaves the first answer typed in a form where another field had one from the start. */
async function leftFirst(tab: Tab) {
  await types(tab, "Window name", "Mira Haddad");
  const chosen = await ticks(tab, "Window agreed");
  await types(tab, "Pie name", "Mira Haddad");
  return { chosen, fixed: await ticks(tab, "Pie agreed") };
}

/** Leaves an answer for a step's button and for a file. */
async function leftForStep(tab: Tab) {
  await types(tab, "Shop name", "Mira Haddad");
  const step = await acts(tab, "Next", (ref) => ({ kind: "click", ref }));
  await types(tab, "Flour name", "Mira Haddad");
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4 made up");
  const file = await acts(tab, "Flour CV", (ref) => ({ kind: "upload", ref, path: "cv.pdf" }));
  return { step, file };
}

/** Leaves an answer whose page changes what comes next, or as the person takes the tab. */
async function leftAsChanged(tab: Tab) {
  await types(tab, "Door name", "Mira Haddad");
  const renamed = await ticks(tab, "Door open");
  await types(tab, "Mask name", "Mira Haddad");
  const masked = await ticks(tab, "Mask agreed");
  await types(tab, "Hand name", "Mira Haddad");
  let left = false;
  tab.page.on("console-message", ({ message }) => {
    left ||= message === "left";
  });
  const mayDrive = () => {
    if (left) throw new PersonsTab();
  };
  return { renamed, masked, taken: await ticks(tab, "Hand agreed", { mayDrive }), left };
}

/** Types a name in the form of `kind` and ticks its box, which leaves the name first. */
async function leftIn(tab: Tab, kind: string) {
  // Black sends all its form holds in letters no one can read, which bytes alone can become.
  const typed = await types(
    tab,
    `${kind} tray name`,
    kind === "Black" ? "ميرا حداد" : "Mira Haddad",
  );
  // A name the page did not take leaves no field, and the tick alone would look the same.
  if (!("acted" in typed.answer)) return typed;
  return ticks(tab, `${kind} tray agreed`);
}

/** Leaves the one name typed in forms that miss a town, each with another answer or none. */
async function leftAlone(tab: Tab) {
  const kinds = ["Red", "Pink", "Green", "White", "Grey", "Black", "Gold"];
  const ends: Record<string, unknown> = {};
  for (const kind of kinds) ends[kind] = await leftIn(tab, kind);
  return ends;
}

const checks = (ref: string): Act => ({ kind: "check", ref, checked: true });

/** Leaves a name for a page that still waits for the person since an earlier act, and sends nothing. */
async function leftSince(tab: Tab) {
  await types(tab, "Seed name", "Samir Khoury");
  const held = await takeOn(tab, "Seed news", checks);
  dropForms();
  await takeOn(tab, "Quiet tray name", (ref) => ({ kind: "type", ref, text: "Mira Haddad" }));
  const quiet = await takeOn(tab, "Quiet tray agreed", checks);
  personActs(tab.page);
  return { held, quiet };
}

/** Looks at a tick as before the person's yes, then takes it, with the field that has the focus. */
async function leftForYes(tab: Tab) {
  await types(tab, "Look tray name", "Mira Haddad");
  const look = await ticks(tab, "Look tray agreed", { before: () => "waits_for_yes" });
  const focus = await inPage(
    tab.page,
    "document.activeElement.closest('label')?.textContent ?? ''",
  );
  return { look, focus, yes: await ticks(tab, "Look tray agreed", { before: () => undefined }) };
}

/** Leaves a name for a list that asks its site for its options, and ticks a box after it. */
async function leftForList(tab: Tab) {
  await types(tab, "List name", "Ali");
  const pick = await acts(tab, "List shift", (ref) => ({
    kind: "select",
    ref,
    option: "Dusk shift",
  }));
  return { pick, tick: await ticks(tab, "List agreed") };
}

const SENDS_READ = "window.sendsRead = true; null";

/** Answers in a form that sends itself as it is read, for the field left and then for the answer. */
async function leftAsRead(tab: Tab) {
  await types(tab, "Read tray name", "Mira Haddad");
  await inPage(
    tab.page,
    `document.addEventListener("change", () => setTimeout(() => { ${SENDS_READ} }), { once: true }); null`,
  );
  const answer = await ticks(tab, "Read");
  await types(tab, "Read tray name", "Samir Khoury");
  await inPage(tab.page, SENDS_READ);
  return { answer, left: await ticks(tab, "Read tray agreed") };
}

// Presses a key and ticks a box outside every form, and counts what the page failed to hear.
const OUTSIDE = `(() => {
  let failed = 0;
  const fails = () => { failed += 1; };
  addEventListener("error", fails);
  document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true }));
  document.querySelector("[name=fresh]").dispatchEvent(new Event("change", { bubbles: true }));
  removeEventListener("error", fails);
  return failed;
})()`;

async function typedIn(tab: Tab) {
  const outside = await inPage(tab.page, OUTSIDE);
  // No other form of the page has all it requires yet, so the first save is seen as one.
  const saves = await types(tab, "Baker's name", "عمر فاروق");
  const savesLast = await types(tab, "Baker's town", "Orchard Lane");
  const name = await types(tab, "Full name", "Mira Haddad");
  await takeOn(tab, "Shift", (ref) => ({ kind: "select", ref, option: "Dawn shift" }));
  return {
    outside,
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

/** Types in forms that mark no field as required. */
const unmarkedIn = async (tab: Tab) => ({
  settles: await types(tab, "Farm name", "Mira Haddad"),
  settlesLast: await types(tab, "Farm town", "Orchard Lane"),
  // The form above is whole as this one saves for the first time.
  saves: await types(tab, "Favourite loaf", "Sourdough"),
  savesLast: await types(tab, "Favourite oven", "Wood fired"),
  filled: await types(tab, "Harvest name", "Mira Haddad"),
  draws: await typesBoth(tab, ["Mill name", "Mill town"]),
  finds: await typesBoth(tab, ["Search town", "Near town"]),
  looksUp: await types(tab, "Hall street", "12 Mill Street"),
  seeks: await types(tab, "Garden street", "12 Mill Street"),
  seeksAgain: await types(tab, "Garden street", "14 Mill Street"),
  seeksList: await types(tab, "Bridge street", "12 Mill Street"),
  seeksTick: await types(tab, "River street", "12 Mill Street"),
  seeksDay: await types(tab, "Gate street", "12 Mill Street"),
});

const leftForOthers = async (tab: Tab) => ({
  answers: await leftByAnswer(tab),
  whole: await leftForWhole(tab),
  firsts: await leftFirst(tab),
  steps: await leftForStep(tab),
  changed: await leftAsChanged(tab),
  // Its press is let go, as the site took an answer at that address in the first step here.
  read: await leftAsRead(tab),
});

const leftBeside = async (tab: Tab) => ({
  besides: await leftAlone(tab),
  since: await leftSince(tab),
  yes: await leftForYes(tab),
  // From the pick in a drawn list on, a form may hold a choice that shows in no field.
  list: await leftForList(tab),
  drew: await leftIn(tab, "Plain"),
});

export const typedSendsOfTab = (run: Run): Promise<void> => pressesOf(run, typedIn);
export const typedUnmarkedOfTab = (run: Run): Promise<void> => pressesOf(run, unmarkedIn);
export const typedLeavesOfTab = (run: Run): Promise<void> => pressesOf(run, leftForOthers);
export const typedBesidesOfTab = (run: Run): Promise<void> => pressesOf(run, leftBeside);

/** Types in boxes whose page sends the form in the same moment, on a tab that holds what is sent. */
export const typedLoadsOfTab = (run: Run) =>
  pressesOf(run, async (tab) => ({
    same: await types(tab, "Weekly hours", "40"),
    other: await types(tab, "Hourly rate", "40"),
    moved: await types(tab, "Day rate", "40"),
    sameFramed: await types(tab, "Shift hours", "40"),
    otherFramed: await types(tab, "Shift code", "40"),
  }));

const dated = (ref: string): Act => ({ kind: "type", ref, text: "02/09/2027" });

/** Types a date for whose key the page goes away with its form, and says whether the agent acts on. */
async function goesWithKey(tab: Tab) {
  const answer = await takeOn(tab, "Joining date", dated);
  const acting = agentActsOn(tab.page);
  return { answer, acting, held: await heldBy(tab) };
}

/** Types a date whose form the page sends only once the agent goes on. */
async function goesLater(tab: Tab) {
  // The form typed in last misses answers, or what this typing asks would be held for that form.
  await types(tab, "City", "Riga");
  const answer = await takeOn(tab, "Moving date", dated);
  // The agent's next act asks for this first.
  answerOver(tab.page, Date.now());
  await inPage(tab.page, "window.siteDone()");
  return { answer, held: await heldBy(tab) };
}

/** Types dates in boxes whose page sends a form with the typing, or as a key goes up after it. */
export const typedDatesOfTab = (run: Run) =>
  pressesOf(run, async (tab) => {
    const dates = {
      // The page fills the last answer this form requires, so it was not whole before the typing.
      filled: await types(tab, "End date", "02/09/2027"),
      // A field typed in before is let go of while the page waits for the load it sent.
      sent: await goesWithKey(tab),
      loads: await types(tab, "Proof date", "02/09/2027"),
      posts: await types(tab, "Tasting date", "02/09/2027"),
    };
    const first = await types(tab, "Tray name", "Mira Haddad");
    const beside = await types(tab, "Leaving date", "02/09/2027");
    const late = await types(tab, "Opening date", "02/09/2027");
    const later = await goesLater(tab);
    return { ...dates, first, beside, late, later, ups: await inPage(tab.page, "window.ups()") };
  });
