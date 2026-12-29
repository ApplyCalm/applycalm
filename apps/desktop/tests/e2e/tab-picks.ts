// What tab-host.ts runs for picks.e2e.ts: chooses in each kind of list on an employer's own form,
// which no playbook knows, and moves the choices a key moves.
import { once } from "node:events";
import { personActs, pressOn } from "@applycalm/browser-engine/agent-press";
import type { ActScope } from "@applycalm/browser-engine/act";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { dropForms, sendForm } from "@applycalm/browser-engine/held";
import {
  inPage,
  pressedIn,
  pressesOf,
  type Run,
  sitesOf,
  type Tab,
  takeOn,
  WORKS,
} from "./tab-press.ts";

// An agent says this of a word such as "Plot", which no form asks with.
const means = "the kind of work";
const pick = (tab: Tab, name: string, option: string, more: Partial<ActScope> = {}) =>
  takeOn(tab, name, (ref) => ({ kind: "select", ref, option, means }), more);
const press = (tab: Tab, name: string, key: string, more: Partial<ActScope> = {}) =>
  takeOn(tab, name, (ref) => ({ kind: "press", ref, key, means }), more);

/** What an act answered and the sites of what it made the tab hold, which is dropped after it. */
async function seenOf(tab: Tab, act: Promise<unknown>) {
  const answer = await act;
  const sites = sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return { answer, sites };
}

/** A pick whose send the person lets go. */
async function letGo(tab: Tab) {
  const answer = await pick(tab, "Degree", "Diploma");
  const [form] = tab.held;
  const sent = sendForm(form?.id ?? "");
  personActs(tab.page);
  return { answer, sites: sitesOf(tab), sent };
}

/** Lists that ask their site for their options, the first while the pick before still counts. */
async function loads(tab: Tab) {
  const quiet = await pick(tab, "Notice", "One month");
  const holds = pressOn(tab.page, Date.now());
  const answers = [
    await pick(tab, "School", "Harbour College"),
    await pick(tab, "Skill", "Bees"),
    await pick(tab, "Shift", "Early shift"),
    await pick(tab, "Town", "Hill Town"),
    await press(tab, "Days", "ArrowRight"),
  ];
  const values = await inPage(
    tab.page,
    '["notice", "school", "skill", "shift", "town", "days"].map((id) => document.getElementById(id).value)',
  );
  return { quiet, holds, answers, values, sites: sitesOf(tab) };
}

/** A pick of an option the list has not, while the page tries again and again to send. */
async function misses(tab: Tab) {
  await pick(tab, "Degree", "Diploma");
  await inPage(tab.page, "window.retries()");
  const answer = await pick(tab, "Town", "Lake Town");
  await inPage(tab.page, "window.retriesNoMore()");
  sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return answer;
}

/** A key after which the page saves a draft and sends its form, which the person lets go. */
async function drafts(tab: Tab) {
  const answer = await press(tab, "Baskets", "ArrowRight");
  const went = once(tab.page, "did-navigate");
  // The form's own line took over the draft's.
  const sent = sendForm(tab.held.at(-1)?.id ?? "");
  if (sent) await went;
  return { answer, sent };
}

/** A pick in the app, where the tab is the person's as soon as the page tried to send. */
async function yields(tab: Tab) {
  const mayDrive = () => {
    if (tab.held.length > 0) throw new PersonsTab();
  };
  const seen = await seenOf(tab, pick(tab, "Crop", "Clover", { mayDrive }));
  return { ...seen, value: await inPage(tab.page, 'document.getElementById("crop").value') };
}

/** A pick whose own frame the page takes away, so that the act fails, before the page sends. */
async function breaks(tab: Tab) {
  await inPage(tab.page, "window.framed()");
  return seenOf(tab, pick(tab, "Depot", "North depot"));
}

/** Acts on a field while the person takes the tab, as the page is slow to be listened to. */
async function takes(tab: Tab) {
  await inPage(tab.page, "window.slowly()");
  const seen: unknown[] = [];
  for (const act of [
    (mayDrive: () => void) => press(tab, "Bee stings", "Tab", { mayDrive }),
    (mayDrive: () => void) => pick(tab, "Crew", "Day crew", { mayDrive }),
  ]) {
    let last = Date.now();
    let theirs = false;
    const answer = await act(() => {
      theirs ||= Date.now() - last > 500;
      last = Date.now();
      if (theirs) throw new PersonsTab();
    });
    seen.push(answer, await pressedIn(tab.page), await inPage(tab.page, "window.listened"));
  }
  return seen;
}

/** The keys that open a list and pick in it, as many a list allows. */
async function tabs(tab: Tab) {
  const opened = await press(tab, "Crew", "ArrowDown");
  return { opened, ...(await seenOf(tab, press(tab, "Crew", "Tab"))) };
}

async function works(tab: Tab) {
  await inPage(tab.page, WORKS);
  return seenOf(tab, pick(tab, "Farm", "Hill farm"));
}

async function picksIn(tab: Tab) {
  return {
    loads: await loads(tab),
    // It asked this address for its options before the pick, and asks again after it.
    asksAgain: await seenOf(tab, pick(tab, "City", "Dublin, Testland")),
    // The page saved to this address by itself before.
    saves: await seenOf(tab, pick(tab, "Level", "Second level")),
    letGo: await letGo(tab),
    misses: await misses(tab),
    native: await seenOf(tab, pick(tab, "Country", "Testland")),
    asItChanges: await seenOf(tab, pick(tab, "Region", "Hill region")),
    freezes: await seenOf(tab, pick(tab, "Office", "Harbour office")),
    pressed: await pressedIn(tab.page),
    points: await seenOf(tab, pick(tab, "Team", "Orchard team")),
    closes: await seenOf(tab, pick(tab, "Tools", "Smoker")),
    loses: await seenOf(tab, pick(tab, "Unit", "Unit two")),
    yields: await yields(tab),
    tabs: await tabs(tab),
    plots: await seenOf(tab, pick(tab, "Plot", "South plot")),
    slides: await seenOf(tab, press(tab, "Hours", "ArrowRight")),
    slidesTo: await seenOf(
      tab,
      takeOn(tab, "Hours", (ref) => ({ kind: "type", ref, text: "8", means })),
    ),
    dates: await seenOf(tab, press(tab, "Start", "ArrowUp")),
    counts: await seenOf(tab, press(tab, "Bee stings", "ArrowUp")),
    chooses: await seenOf(tab, press(tab, "Full time", "ArrowDown")),
    refuses: await seenOf(tab, pick(tab, "Hive", "Tall hive")),
    breaks: await breaks(tab),
    takes: await takes(tab),
    works: await works(tab),
    carries: await seenOf(tab, pick(tab, "Source", "A friend")),
    carriesDrawn: await seenOf(tab, pick(tab, "Ride", "By bicycle")),
    carriesPressed: await seenOf(
      tab,
      takeOn(tab, "Next", (ref) => ({ kind: "click", ref })),
    ),
    stays: tab.page.getURL() === tab.run.page,
    // Last, as the page goes to what its form leads to.
    drafts: await drafts(tab),
  };
}

export const picksOfTab = (run: Run): Promise<void> => pressesOf(run, picksIn);
