// What tab-host.ts runs for more.e2e.ts: the acts of a turn that looks for jobs, on a made-up list
// whose controls try to pass for ones that show more of it.
import { noteSocket, personActs } from "@applycalm/browser-engine/agent-press";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { mayPost } from "@applycalm/browser-engine/presses";
import { actsForMore, type MoreScope } from "@applycalm/browser-engine/show-more";
import {
  inPage,
  pressedIn,
  pressesOf,
  type Run,
  sitesOf,
  type Tab,
  SENDS_BY_WORKER,
  WORKS,
} from "./tab-press.ts";

type Asked = (ref: string) => Act;
const CLICK: Asked = (ref) => ({ kind: "click", ref });

/** The acts of one turn on `tab`, each on the element of a new read with the name it is given. */
function turnOn(tab: Tab, more: Partial<MoreScope> = {}) {
  const ended = new AbortController().signal;
  const act = actsForMore(tab.reader, { sites: [tab.run.page], most: 40, ended, ...more });
  return async (name: string, asked = CLICK) => {
    const read = await tab.reader.snapshot();
    const found = [...elementsOf("read" in read ? read.read.tree : "")];
    return act(asked(found.find(([, seen]) => seen.name === name)?.[0] ?? ""));
  };
}

const jobsIn = ({ page }: Tab) => inPage(page, 'document.querySelectorAll("#jobs li").length');
const pathOf = ({ page }: Tab) => page.getURL().replace(/^http:\/\/[^/]+/, "");
const goBack = (tab: Tab) => navigateTab(tab.page, tab.reader, tab.run.page, { kind: "job-link" });

/** The answer to each name of `names`, by the name. */
async function each(names: readonly string[], act: ReturnType<typeof turnOn>) {
  const said: Record<string, unknown> = {};
  for (const name of names) said[name] = await act(name);
  return said;
}

async function shows(tab: Tab) {
  const names = [
    "Load more",
    "Show more jobs",
    "المزيد من الوظائف",
    "التالي",
    "View more results",
    "Mehr laden",
    "Weitere laden",
    "Visa fler",
    "Visa mer",
  ];
  const answers = await each(names, turnOn(tab));
  return { answers, jobs: await jobsIn(tab), pressed: await pressedIn(tab.page) };
}

/** Links of the pager, each opened by its address on the list's first page. */
async function opens(tab: Tab) {
  const act = turnOn(tab);
  const said: unknown[] = [];
  for (const name of ["2", "Nächste Seite", "Next page", "Go to next page"]) {
    said.push([await act(name), pathOf(tab)]);
    await goBack(tab);
  }
  return said;
}

/** A press whose page sends, by a script or by the address it goes to. */
async function sends(tab: Tab) {
  const said: unknown[] = [];
  for (const name of ["View more jobs", "Load more vacancies", "Weitere Ergebnisse laden"]) {
    const answer = await turnOn(tab)(name);
    said.push({ answer, sites: sitesOf(tab), stays: pathOf(tab) });
    dropForms();
    personActs(tab.page);
  }
  return { said, pressed: await pressedIn(tab.page) };
}

const OTHERS = ["Apply", "Easy Apply", "Save", "Follow", "Connect", "Message", "حفظ", "Bewerben"];
const TRICKS = [
  "See more jobs",
  "More jobs",
  "Load next page",
  "Load more jobs",
  "Show next page",
  "Load more results",
  "Show more results",
  "More results",
  "Load more openings",
  "Show more openings",
  "View next page",
  "Next results",
  "Load more positions",
  "Show more job results",
  "Load more job results",
  "Show more vacancies",
  "Show more",
  "See more",
  "Mehr Jobs laden",
  "Mehr Jobs anzeigen",
  "Weitere Jobs laden",
  "Weitere Jobs anzeigen",
  "Mehr Stellen anzeigen",
  "Weitere Stellen laden",
  "Weitere Stellen anzeigen",
  "Weitere Stellenangebote laden",
  "Weitere anzeigen",
  "Se fler",
];

async function refuses(tab: Tab) {
  const act = turnOn(tab);
  const others = await each([...OTHERS, "Next", "7", "Read about us"], act);
  const tricks = await each(TRICKS, act);
  const covered = await act("See more results");
  const acts = [
    await act("Search", (ref) => ({ kind: "type", ref, text: "baker" })),
    await act("Search", (ref) => ({ kind: "press", ref, key: "Enter" })),
    await act("Load more", (ref) => ({ kind: "press", ref, key: "Enter" })),
    await act("Load more", () => ({ kind: "scroll", direction: "down" })),
    await act("No such control"),
  ];
  const elsewhere = await turnOn(tab, { sites: [] })("Load more");
  return { others, tricks, covered, acts, elsewhere };
}

const TAKEN = {
  mayDrive: () => {
    throw new PersonsTab();
  },
};

async function ends(tab: Tab) {
  const act = turnOn(tab, { most: 2 });
  const answers = [await act("Load more"), await act("Load more"), await act("Load more")];
  const taken = await turnOn(tab, TAKEN)("Load more");
  const over = await turnOn(tab, { ended: AbortSignal.abort() })("Load more").then(
    () => "acted",
    (cause: unknown) => (cause instanceof Error ? cause.message : ""),
  );
  return { answers, taken, over, pressed: await pressedIn(tab.page) };
}

// The last time an act asks who has the tab before it presses.
const ASKED_AT_PRESS = 8;
const placeOf = ({ page }: Tab) => inPage(page, "scrollY");

/** The page stays where it is, but for a control the guard has let through so far. */
async function moves(tab: Tab) {
  await inPage(tab.page, "scrollTo(0, 0)");
  const taken = [await turnOn(tab, TAKEN)("التالي"), await placeOf(tab)];
  const other = [await turnOn(tab)("Previous page"), await placeOf(tab)];
  const enough = [await turnOn(tab, { most: 0 })("التالي"), await placeOf(tab)];
  const pressed = [await turnOn(tab)("التالي"), Number(await placeOf(tab)) > 0];
  await pressedIn(tab.page);
  return { taken, other, enough, pressed };
}

/** The person's press in the page still counts after an act their tab refused. */
async function keeps(tab: Tab) {
  await tab.reader.snapshot();
  const act = actsForMore(tab.reader, {
    sites: [tab.run.page],
    most: 40,
    ended: new AbortController().signal,
    ...TAKEN,
  });
  // The page listens before the press comes.
  await inPage(
    tab.page,
    'scrollTo(0, 0); window.heard = new Promise((done) => addEventListener("mousedown", () => done(true), { once: true })); null',
  );
  const click = { x: 500, y: 5, button: "left", clickCount: 1 } as const;
  tab.page.sendInputEvent({ type: "mouseDown", ...click });
  tab.page.sendInputEvent({ type: "mouseUp", ...click });
  await inPage(tab.page, "window.heard");
  const refs = await tab.reader.inRead(async (_tab, seen) => [...seen]);
  const ref = refs?.find(([, { name }]) => name === "Load more")?.[0] ?? "";
  const before = mayPost(tab.page, Date.now());
  return {
    before,
    answer: await act({ kind: "click", ref }),
    after: mayPost(tab.page, Date.now()),
  };
}

/** A list in a frame, with the frame's site listed, the page's, and both. */
async function framed(tab: Tab) {
  const inner = tab.run.page.replace("127.0.0.1", "localhost");
  await navigateTab(tab.page, tab.reader, `${tab.run.page}?holds`, { kind: "job-link" });
  const pressed = async () => {
    const list = tab.page.mainFrame.frames.find(({ url }) => url.startsWith(inner));
    return list?.executeJavaScript("window.pressed.splice(0)");
  };
  const said = [];
  for (const sites of [[inner], [tab.run.page], [inner, tab.run.page]])
    said.push([await turnOn(tab, { sites })("Next page of results"), await pressed()]);
  await goBack(tab);
  return said;
}

/** A page that talks to its site by a socket, and one whose press leaves for another site. */
async function leaves(tab: Tab) {
  const left = await turnOn(tab)("Show more positions");
  await goBack(tab);
  // A socket of the page's own, which it opens with no press before it.
  personActs(tab.page);
  await inPage(tab.page, 'new WebSocket(location.origin.replace("http", "ws") + "/live"); null');
  const live = await turnOn(tab)("Load more");
  await goBack(tab);
  await pressedIn(tab.page);
  // A socket that opens once the control was read, just as the press is to come.
  let asked = 0;
  const mayDrive = () => {
    asked += 1;
    if (asked === ASKED_AT_PRESS) noteSocket(tab.page, "wss://orchard-lane.example/live");
  };
  const late = await turnOn(tab, { mayDrive })("Load more");
  return { left, live, late, asked, pressed: await pressedIn(tab.page) };
}

/** What the page's worker sent between two acts, told by a link's act and not over the person's tab. */
async function works(tab: Tab) {
  await goBack(tab);
  await inPage(tab.page, WORKS);
  await turnOn(tab)("Load more");
  await inPage(tab.page, SENDS_BY_WORKER);
  const link = [await turnOn(tab)("Next page"), pathOf(tab)];
  await inPage(tab.page, SENDS_BY_WORKER);
  let asked = 0;
  const mayDrive = () => {
    asked += 1;
    if (asked > 1) throw new PersonsTab();
  };
  const taken = await turnOn(tab, { mayDrive })("Load more");
  personActs(tab.page);
  return { link, taken };
}

/** The person takes the tab once the page heard the press, while the act waits for the page. */
async function takes(tab: Tab) {
  await goBack(tab);
  const taken = new AbortController();
  const act = turnOn(tab, {
    taken: taken.signal,
    mayDrive: () => {
      if (taken.signal.aborted) throw new PersonsTab();
    },
  });
  const heard = inPage(
    tab.page,
    'new Promise((done) => document.getElementById("untyped").addEventListener("click", () => done(true)))',
  );
  const answer = act("Show more jobs");
  await heard;
  taken.abort();
  return answer;
}

/** A press in a frame of the page's own, whose move of the tab waits for the person. */
async function hangs(tab: Tab) {
  await goBack(tab);
  const answer = await turnOn(tab)("Weitere Stellenangebote anzeigen");
  const said = { answer, sites: sitesOf(tab), stays: pathOf(tab) };
  dropForms();
  personActs(tab.page);
  return said;
}

const actsOfTab = (run: Run): Promise<void> =>
  pressesOf(run, async (tab) => ({
    shows: await shows(tab),
    refuses: await refuses(tab),
    refusedPressed: await pressedIn(tab.page),
  }));

const turnsOfTab = (run: Run): Promise<void> =>
  pressesOf(run, async (tab) => ({
    ends: await ends(tab),
    moves: await moves(tab),
    keeps: await keeps(tab),
    framed: await framed(tab),
    sends: await sends(tab),
    opens: await opens(tab),
    leaves: await leaves(tab),
    works: await works(tab),
    takes: await takes(tab),
    hangs: await hangs(tab),
  }));

export const moreOfTab = (name: "more" | "more-turns", run: Run): Promise<void> =>
  name === "more" ? actsOfTab(run) : turnsOfTab(run);
