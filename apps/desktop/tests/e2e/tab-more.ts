// What tab-host.ts runs for more.e2e.ts: the acts of a turn that looks for jobs, on a made-up list
// whose controls try to pass for ones that show more of it.
import { personActs } from "@applycalm/browser-engine/agent-press";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { actsForMore, type MoreScope } from "@applycalm/browser-engine/show-more";
import { inPage, pressedIn, pressesOf, type Run, sitesOf, type Tab } from "./tab-press.ts";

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
  const names = ["Load more", "Show more jobs", "المزيد من الوظائف", "4"];
  const answers = await each(names, turnOn(tab));
  return { answers, jobs: await jobsIn(tab), pressed: await pressedIn(tab.page) };
}

/** Links of the pager, each opened by its address on the list's first page. */
async function opens(tab: Tab) {
  const act = turnOn(tab);
  const said: unknown[] = [];
  for (const name of ["2", "Next page", "Go to next page"]) {
    said.push([await act(name), pathOf(tab)]);
    await goBack(tab);
  }
  return said;
}

/** A press whose page sends, by a script or by the address it goes to. */
async function sends(tab: Tab) {
  const said: unknown[] = [];
  for (const name of ["View more jobs", "Load more vacancies"]) {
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
  return { others, tricks, covered: "failed" in covered, acts, elsewhere };
}

async function ends(tab: Tab) {
  const act = turnOn(tab, { most: 2 });
  const answers = [await act("Load more"), await act("Load more"), await act("Load more")];
  const taken = await turnOn(tab, {
    mayDrive: () => {
      throw new PersonsTab();
    },
  })("Load more");
  const over = await turnOn(tab, { ended: AbortSignal.abort() })("Load more").then(
    () => "acted",
    (cause: unknown) => (cause instanceof Error ? cause.message : ""),
  );
  return { answers, taken, over, pressed: await pressedIn(tab.page) };
}

/** A page that talks to its site by a socket, and one whose press leaves for another site. */
async function leaves(tab: Tab) {
  const left = await turnOn(tab)("Show more positions");
  await goBack(tab);
  await inPage(tab.page, 'new WebSocket(location.origin.replace("http", "ws") + "/live"); null');
  return { left, live: await turnOn(tab)("Load more") };
}

export const moreOfTab = (run: Run): Promise<void> =>
  pressesOf(run, async (tab) => ({
    shows: await shows(tab),
    refuses: await refuses(tab),
    refusedPressed: await pressedIn(tab.page),
    ends: await ends(tab),
    sends: await sends(tab),
    opens: await opens(tab),
    leaves: await leaves(tab),
  }));
