// What tab-host.ts runs for acts-apart.e2e.ts: the person submits a form in one tab while the agent
// acts in another one, whose scripts reach the form or not (ARCHITECTURE §4.4).
import { once } from "node:events";
import { agentPressed, personActs } from "@applycalm/browser-engine/agent-press";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { COUNTRY_ENDS } from "@applycalm/browser-engine/guard/domain";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { dropForms } from "@applycalm/browser-engine/held";
import { agentMoves, PRESS_COUNTS_MS, pressOnOk } from "@applycalm/browser-engine/presses";
import { openPages } from "@applycalm/browser-engine/reach";
import { actsForMore } from "@applycalm/browser-engine/show-more";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { session, type WebContents } from "electron";
import {
  actOn,
  inPage,
  openApart,
  openFrom,
  personSubmits,
  pressesOf,
  type Run,
  SENDS_BY_WORKER,
  sitesOf,
  type Tab,
  takeOn,
  WORKS,
} from "./tab-press.ts";

/** Whether the form left or waits for Send it, once `sends` had the page send it. */
async function endOf(tab: Tab, sends: () => Promise<unknown>) {
  const held = new Promise<string>((done) => tab.waiting.push(() => done("held")));
  const answered = inPage(tab.page, "window.answered()");
  await sends();
  const end = await Promise.race([held, answered]);
  tab.waiting.splice(0);
  sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return end;
}

/** The person's own press on Submit, once the tab heard it. */
async function presses(page: WebContents) {
  const heard = once(page, "before-mouse-event");
  await personSubmits(page);
  await heard;
}

/** The person submits while an act of the agent's runs on `other`, until the form left or waits. */
async function during(tab: Tab, other: WebContents) {
  const act = Promise.withResolvers<void>();
  const acting = agentMoves(other, () => act.promise);
  const end = await endOf(tab, () => presses(tab.page));
  act.resolve();
  await acting;
  return end;
}

/** The person's press on Submit, which the page hears and only gets its form ready on. */
async function readies(page: WebContents) {
  await inPage(
    page,
    "window.later = true; window.readied = new Promise((done) => { window.ready = done; }); null",
  );
  await presses(page);
  await inPage(page, "window.readied");
}

/** The person presses, `acts` follows, and only then the page sends its form. */
async function after(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  const from = Date.now();
  await readies(page);
  await acts();
  const end = await endOf(tab, () => inPage(page, "window.sends(); null"));
  if (Date.now() - from >= PRESS_COUNTS_MS) throw new Error("The press was over by itself");
  await inPage(page, "window.later = false");
  return end;
}

/** The person presses, `acts` follows, and then the site's worker sends for the page. */
async function byWorkerAfter(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  await readies(page);
  await acts();
  const end = await inPage(page, SENDS_BY_WORKER);
  await inPage(page, "window.later = false");
  sitesOf(tab);
  dropForms();
  for (const each of openPages()) personActs(each);
  return end;
}

/** The agent presses a button on `page`, as step.ts notes it. */
const agentPresses = (page: WebContents) =>
  agentMoves(page, async () => agentPressed(page, Date.now()));

const actsOn = (page: WebContents) => agentMoves(page, async () => undefined);

/** The person's page opened a tab of another site, that one a third, and the one between closed. */
async function afterOrphaned(tab: Tab) {
  const [between, third] = ["localhost", "jobs.orchard.example"].map((host) =>
    tab.run.page.replace("127.0.0.1", host),
  );
  const opened = await openFrom(tab.page, between);
  const last = await openFrom(opened, third);
  const closed = once(opened, "destroyed");
  opened.close();
  await closed;
  const end = await after(tab, () => actsOn(last));
  last.close();
  return end;
}

/** A page of the form's site opened an empty one, which keeps that site, and went elsewhere. */
async function afterBlank(tab: Tab) {
  const near = await openApart(tab, tab.run.page);
  const empty = await openFrom(near, "about:blank");
  await near.loadURL(tab.run.page.replace("127.0.0.1", "localhost"));
  const end = await after(tab, () => actsOn(empty));
  for (const each of [near, empty]) each.close();
  return end;
}

/** The employer page or the questions of an application system, at a host of `system`. */
const systemPage = ({ run }: Tab, system: string) =>
  run.page.replace("127.0.0.1", `apply.${system}.example`);
const questionsOf = (tab: Tab, system: string) => `${systemPage(tab, system)}-inside`;
/** Has `page` hold a frame of `address` in place of the one it held. */
const holds = (page: WebContents, address: string) =>
  inPage(page, `window.holds(${JSON.stringify(address)})`);

/** The agent types in the questions of `system` that `theirs` holds. */
async function types(theirs: Tab, system: string) {
  const scope = { confirmedSites: [questionsOf(theirs, system)] };
  const answer = await actOn(theirs, { kind: "type", name: "City" }, scope);
  if (!("acted" in answer)) throw new Error(JSON.stringify(answer));
}

/** A turn that looks for jobs is refused a control there, once it scrolled to it. */
async function looksForMore(theirs: Tab, system: string) {
  const { page, reader } = theirs;
  const sites = [page.getURL(), questionsOf(theirs, system)];
  const act = actsForMore(reader, { sites, most: 1, ended: new AbortController().signal });
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, { name }]) => name === "Load more jobs")?.[0] ?? "";
  const answer = await act({ kind: "click", ref });
  if (!("refused" in answer) || answer.refused !== "only_shows_more")
    throw new Error(JSON.stringify(answer));
}

/** The agent presses Tab in the page's last field, before the frame. */
async function tabsOn(theirs: Tab) {
  const scope = { confirmedSites: [theirs.page.getURL()] };
  const answer = await takeOn(
    theirs,
    "Notes",
    (ref) => ({ kind: "press", ref, key: "Tab" }),
    scope,
  );
  if (!("acted" in answer)) throw new Error(JSON.stringify(answer));
  if (!(await inPage(theirs.page, "document.activeElement.title === 'Questions'")))
    throw new Error("The focus is not in the frame");
}

/** The process of the frame `page` holds of another site ends, as in a crash. */
async function crashes(page: WebContents) {
  const frame = page.mainFrame.framesInSubtree.at(-1);
  if (frame === undefined || frame.osProcessId === page.mainFrame.osProcessId)
    throw new Error("The frame has no process of its own");
  process.kill(frame.osProcessId, "SIGKILL");
  while (!frame.isDestroyed()) await inPage(page, "null");
}

/**
 * The pages of two employers hold the same application system in a frame. `afterAround`: the agent
 * acted on the page around it alone. `afterInside`: then in the frame, whose site both pages show.
 * `afterMore`: it only looked at a control there. `afterWithin`: it acted on a page of the system's
 * own. `afterFrameMoved`: the frame it acted in goes on to the system the person's page holds.
 * `afterTabbed`: its Tab key went on from the page around it into the frame. `afterCrash`: the frame
 * crashed, so nothing of it can be read, and the agent acted on the page around it.
 */
async function afterFramed(tab: Tab) {
  const other = await openApart(tab, tab.run.page.replace("127.0.0.1", "localhost"));
  const systems = ["system", "meadow", "guild", "harbour", "chapel", "crater"];
  const local = [tab.run.page, other.getURL(), ...systems.map((one) => systemPage(tab, one))];
  allowLocalSites(local.map((address) => new URL(address).origin));
  // The first tab's reader holds the debugger of each tab its page opened.
  await tab.reader.close();
  const reader = pageReaderFor(other);
  const theirs = { ...tab, page: other, reader };
  const both = async (system: string) => {
    for (const page of [tab.page, other]) await holds(page, questionsOf(tab, system));
  };
  await both("system");
  const afterAround = await after(tab, () => actsOn(other));
  const afterInside = await after(tab, () => types(theirs, "system"));
  await both("meadow");
  const afterMore = await after(tab, () => looksForMore(theirs, "meadow"));
  await holds(tab.page, questionsOf(tab, "guild"));
  const own = await openApart(tab, systemPage(tab, "guild"));
  const afterWithin = await after(tab, () => actsOn(own));
  own.close();
  await holds(other, questionsOf(tab, "system"));
  await types(theirs, "system");
  await holds(tab.page, questionsOf(tab, "harbour"));
  const afterFrameMoved = await after(tab, async () => {
    await actsOn(other);
    await inPage(other, `window.moves(${JSON.stringify(questionsOf(tab, "harbour"))})`);
  });
  await both("chapel");
  const afterTabbed = await after(tab, () => tabsOn(theirs));
  await holds(other, questionsOf(tab, "crater"));
  await crashes(other);
  const afterCrash = await after(tab, () => actsOn(other));
  await reader.close();
  other.close();
  const moved = { afterFrameMoved, afterTabbed, afterCrash };
  return { afterAround, afterInside, afterMore, afterWithin, ...moved };
}

/**
 * The form is on a company's site whose host ends as others of its country do. The agent acts on
 * another company's page there, and then on a page of the form's own company.
 */
async function afterCountry(tab: Tab) {
  const at = (host: string) => tab.run.page.replace("127.0.0.1", host);
  allowLocalSites([new URL(at("one.co.uk")).origin]);
  await tab.page.loadURL(at("one.co.uk"));
  // The page came anew, so it takes no input before it was read.
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  const other = await openApart(tab, at("two.co.uk"));
  const afterCompany = await after(tab, () => actsOn(other));
  await other.loadURL(at("jobs.one.co.uk"));
  const afterSister = await after(tab, () => actsOn(other));
  await reader.close();
  other.close();
  return { afterCompany, afterSister };
}

/** Of `ends`, those under which Chromium lets one site leave a cookie for another. */
async function sharing(ends: Iterable<string>): Promise<string[]> {
  const { cookies } = session.fromPartition("country-ends");
  const shared: string[] = [];
  for (const domain of ends)
    try {
      await cookies.set({ url: `https://one.${domain}/`, name: "left", value: "here", domain });
      shared.push(domain);
    } catch (refused) {
      if (!String(refused).includes("EXCLUDE_INVALID_DOMAIN")) throw refused;
    }
  return shared;
}

async function actsIn(tab: Tab) {
  // A page that was never read draws nothing in a hidden window, and so takes no input.
  await tab.reader.snapshot();
  const elsewhere = tab.run.page.replace("127.0.0.1", "localhost");
  const apart = await openApart(tab, elsewhere);
  const near = await openApart(tab, tab.run.page);
  const seen = {
    besideApart: await during(tab, apart),
    besideNear: await during(tab, near),
    besideItself: await during(tab, tab.page),
    afterNone: await after(tab, async () => undefined),
    afterApart: await after(tab, () => actsOn(apart)),
    afterNear: await after(tab, () => actsOn(near)),
    // The page the agent acted on moves to the form's own site before the form leaves.
    afterMoved: await after(tab, async () => {
      await actsOn(apart);
      await apart.loadURL(tab.run.page);
    }),
  };
  await apart.loadURL(elsewhere);
  // It moves there while the form's page asks the person a question, which they then say OK to.
  const afterAsked = await after(tab, async () => {
    await actsOn(apart);
    const ok = pressOnOk(tab.page, Date.now);
    await apart.loadURL(tab.run.page);
    ok();
  });
  await apart.loadURL(elsewhere);
  // The page goes away again, once it could have told the form to leave.
  const afterLeft = await after(tab, async () => {
    await actsOn(apart);
    await apart.loadURL(tab.run.page);
    await apart.loadURL(elsewhere);
  });
  // Nobody can tell which page asked a worker to send, so an act anywhere ends the press for it.
  // Both pages showed the form's site before, so its worker may be theirs.
  await inPage(tab.page, WORKS);
  const workerAfterNone = await byWorkerAfter(tab, async () => undefined);
  const workerAfterNear = await byWorkerAfter(tab, () => agentPresses(near));
  const workerAfterApart = await byWorkerAfter(tab, () => agentPresses(apart));
  // The person's OK to a question the page asked before the act is a press after it.
  const workerAfterOk = await byWorkerAfter(tab, async () => {
    const ok = pressOnOk(tab.page, Date.now);
    await agentPresses(apart);
    ok();
  });
  for (const each of [near, apart]) each.close();
  const framed = await afterFramed(tab);
  const [afterOrphan, afterEmpty] = [await afterOrphaned(tab), await afterBlank(tab)];
  const byWorker = { workerAfterNone, workerAfterNear, workerAfterApart, workerAfterOk };
  const ends = { shared: await sharing([...COUNTRY_ENDS, "co.fr", "example.com"]) };
  const country = { ...(await afterCountry(tab)), ...ends };
  const lone = { afterAsked, afterLeft, afterOrphan, afterEmpty };
  return { ...seen, ...lone, ...byWorker, ...framed, ...country };
}

export const actsApartOfTab = (run: Run): Promise<void> => pressesOf(run, actsIn);
