// What tab-host.ts runs for closed-parts.e2e.ts: opens the closed parts of an employer's own form as
// the agent does, fills a field inside one, and tries those that do something else when pressed.
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { personActs, pressOn, pressSettled } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import { actOn, pressedIn, pressesOf, refOf, type Run, sitesOf, type Tab } from "./tab-press.ts";
import { until } from "./until.ts";

// Those that say that they are closed with no heading that proves it.
const UNPROVED = [
  "Certificates",
  "Awards",
  "Hobbies",
  "Travel",
  "Tools",
  "Licences",
  "Memberships",
  "Volunteering",
  "Patents",
  "Projects",
];
// Those that are the heading of a closed part, and do or say something more.
const MORE = [
  "Submit application",
  "Your answers",
  "Your details",
  "Your plans",
  "Languages",
  "Courses",
  "More links",
  "More about you",
];
// Those that are all their heading holds, and no closed part the agent may open.
const STAYS = [
  // Open by now, so a press would close it over what was filled.
  "Profile Information",
  "Edit",
  "Alerts",
  "Actions",
  "Choose a day",
  "Tips",
  "Bank details",
  "Your papers",
  // One with a link in it, which the read gives no name.
  "",
  "Notes",
  "Ideas",
  "Seasons",
];
// One that something else covers, one that renames itself, and one in a frame of another site.
const ELSEWHERE = ["References", "Formal Education", "More skills"];

/** Takes the press on the button named `name`, and leaves what the page then sends held. */
async function takes(tab: Tab, name: string, more: Partial<ActScope> = {}) {
  const ref = await refOf(tab.reader, "button", name);
  const ended = new AbortController().signal;
  const scope = { folder: "", confirmedSites: [tab.run.page], ended, ...more };
  return actTab(tab.reader, scope, { kind: "click", ref });
}

/** Presses `name`, and ends the wait after it, as a press of the person's does. */
async function press(tab: Tab, name: string) {
  const answer = await takes(tab, name);
  personActs(tab.page);
  return answer;
}

/** What a press of each of `names` answers, one after the other. */
async function pressEach(tab: Tab, names: readonly string[]) {
  const answers: [string, unknown][] = [];
  for (const name of names) answers.push([name, await press(tab, name)]);
  return Object.fromEntries(answers);
}

// Longer than a press waits for a quiet page, so the act asks the page about its part by then.
const SETTLED_MS = 1000;

/**
 * What a press of `name` answers, and how long it took from the press on. Where a `person` is given,
 * they take the tab once the press settled.
 */
async function fromPress(tab: Tab, name: string, person?: AbortController) {
  personActs(tab.page);
  const answer = takes(tab, name, person === undefined ? {} : { taken: person.signal });
  await until("press", () => pressOn(tab.page, Date.now()) || undefined);
  const from = Date.now();
  if (person !== undefined) {
    await until("end of the press", () =>
      pressSettled(tab.page, Date.now(), SETTLED_MS) ? true : undefined,
    );
    person.abort();
  }
  return { answer: await answer, ms: Date.now() - from };
}

/** Presses whose page stands still after them, as the person takes the tab, and with nobody there. */
async function busy(tab: Tab) {
  const stopped = await fromPress(tab, "Travels", new AbortController());
  const late = await fromPress(tab, "Publications");
  return {
    stopped: { answer: stopped.answer, soon: stopped.ms < 4000 },
    late: { answer: late.answer, soon: late.ms < 8000 },
  };
}

/** Presses a part whose page sends the form for it, and drops what is held. */
async function sends(tab: Tab, name: string) {
  const answer = await takes(tab, name);
  const held = { answer, sites: sitesOf(tab), stays: tab.page.getURL() === tab.run.page };
  dropForms();
  personActs(tab.page);
  return held;
}

async function partsIn(tab: Tab) {
  const closed = await refOf(tab.reader, "textbox", "Full name");
  // First, as every press after a field was typed in has the hold of leaving that field too.
  const sending = {
    posts: await sends(tab, "Additional Information"),
    submits: await sends(tab, "Job-Specific Information"),
    leaves: await sends(tab, "Voluntary Disclosures"),
  };
  await pressedIn(tab.page);
  const opened = {
    profile: await press(tab, "Profile Information"),
    // What the part holds is filled as any field is.
    name: await actOn(tab, { kind: "type", name: "Full name" }),
    jobs: await press(tab, "Employment History"),
    employer: await actOn(tab, { kind: "type", name: "Employer" }),
    arabic: await press(tab, "المستندات"),
    redrawn: await press(tab, "Referred by"),
    framed: await press(tab, "Skills"),
  };
  const pressed = await pressedIn(tab.page);
  const held = tab.held.length;
  const all = await press(tab, "Expand all sections");
  const unproved = await pressEach(tab, UNPROVED);
  const more = await pressEach(tab, MORE);
  const stays = await pressEach(tab, STAYS);
  const elsewhere = await pressEach(tab, ELSEWHERE);
  const touched = await pressedIn(tab.page);
  // Its page does nothing for the press. The next one is a step, whose mark tells nothing.
  const stuck = { part: await press(tab, "Interests"), step: await press(tab, "Add another") };
  return {
    sending,
    opening: { closed, opened, pressed, held },
    unproved: { all, ...unproved },
    more,
    stays,
    elsewhere,
    touched,
    stuck,
    busy: await busy(tab),
    leaves: await press(tab, "Research"),
  };
}

export const closedPartsOfTab = (run: Run): Promise<void> => pressesOf(run, partsIn);
