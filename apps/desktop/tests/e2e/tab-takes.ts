// What tab-host.ts runs for takes.e2e.ts: the person takes the tab, or the turn ends, while an act
// of the agent's waits for its field, while a page it opens still loads, and while it reads one.
import { getEventListeners, once } from "node:events";
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { setImmediate } from "node:timers/promises";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { navigateTab, navigateWithin } from "@applycalm/browser-engine/navigate";
import { agentDrives, PersonsTab } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 800 };
// The page never answers, so a move no take ends lasts this long.
const LOAD_MS = 3000;
// An act that asked for no leave during this many trips to its page waits for its field.
const QUIET_TRIPS = 50;

/** What `step` gave, or what it was refused with. */
const outcomeOf = (step: Promise<unknown>) =>
  step.catch((cause: unknown) => {
    if (cause instanceof PersonsTab) return "persons_tab";
    return cause instanceof Error ? cause.message : String(cause);
  });

/** An act of the agent's on the element of a role and name. */
type Waits = { readonly role: string; readonly name: string } & (
  | { readonly kind: "type"; readonly text: string }
  | { readonly kind: "select"; readonly option: string }
  | { readonly kind: "check"; readonly checked: boolean }
);

const WAITS: readonly Waits[] = [
  { role: "textbox", name: "Town", kind: "type", text: "Orchard" },
  { role: "combobox", name: "Team", kind: "select", option: "Hives" },
  { role: "checkbox", name: "I have a hat", kind: "check", checked: true },
];

interface Host {
  readonly page: WebContents;
  readonly reader: PageReader;
  readonly folder: string;
  readonly form: string;
}

/** A press of the person's in `page`, once the tab heard it. */
async function personPresses(page: WebContents) {
  const heard = once(page, "before-mouse-event");
  const at = { x: SIZE.width - 20, y: SIZE.height - 20, button: "left", clickCount: 1 } as const;
  page.sendInputEvent({ type: "mouseDown", ...at });
  await heard;
  page.sendInputEvent({ type: "mouseUp", ...at });
}

/** How the tab leaves the agent, or its turn ends: `held` is a press once a form was held. */
type How = "take" | "press" | "held" | "end";

/** `waits` on a field that takes no answer until the tab was taken, or the turn ended, as `how` says. */
async function actWaits(host: Host, { role, name, ...act }: Waits, how: How) {
  const { page, reader, folder, form } = host;
  await navigateTab(page, reader, form, { kind: "job-link" });
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, seen]) => seen.role === role && seen.name === name)?.[0] ?? "";
  const owner = agentDrives(page, () => undefined);
  const turn = new AbortController();
  let asked = 0;
  const scope = {
    folder,
    confirmedSites: [form],
    ended: turn.signal,
    taken: owner.taken,
    mayDrive: () => {
      asked += 1;
      owner.agentMay();
    },
  };
  const asks: Act = { ...act, ref };
  const acting = outcomeOf(owner.agentActs(() => actTab(reader, scope, asks)));
  const seen = { asked: 0, quiet: 0 };
  while (seen.quiet < QUIET_TRIPS) {
    await page.executeJavaScript("0");
    seen.quiet = asked === seen.asked && asked > 0 ? seen.quiet + 1 : 0;
    seen.asked = asked;
  }
  if (how === "take") owner.toPerson();
  if (how === "end") turn.abort();
  if (how === "held") owner.toPerson("held");
  if (how === "held" || how === "press") await personPresses(page);
  await page.executeJavaScript("window.wakes()");
  const answer = await acting;
  owner.stop();
  const kept: unknown = await page.executeJavaScript("window.kept()");
  return { answer, kept };
}

/** What an act tells of a box once the person took the tab while the act read it back. */
async function takenAsTyped({ page, reader, folder, form }: Host) {
  await navigateTab(page, reader, form, { kind: "job-link" });
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, seen]) => seen.name === "Pay")?.[0] ?? "";
  const owner = agentDrives(page, () => undefined);
  page.once("console-message", () => owner.toPerson());
  const scope = {
    folder,
    confirmedSites: [form],
    ended: new AbortController().signal,
    taken: owner.taken,
    mayDrive: owner.agentMay,
  };
  const answer = await outcomeOf(
    owner.agentActs(() => actTab(reader, scope, { kind: "type", ref, text: "4000" })),
  );
  owner.stop();
  return answer;
}

/** Each of `WAITS` in turn, on a page of its own. */
async function everyWait(host: Host, how: How) {
  const outcomes = [];
  for (const one of WAITS) outcomes.push(await actWaits(host, one, how));
  return outcomes;
}

/** The agent's move to a page that never answers, as the person takes the tab as `how` says. */
async function moveWaits({ page, reader, form }: Host, how: "take" | "held") {
  await navigateTab(page, reader, form, { kind: "job-link" });
  const owner = agentDrives(page, () => undefined);
  const never = new URL("/never", form).href;
  const move = navigateWithin(LOAD_MS, { mayMove: owner.agentMay, stops: owner.taken });
  const starts = once(page, "did-start-navigation");
  const moving = outcomeOf(move(page, reader, never, { kind: "job-link" }));
  await starts;
  if (how === "take") owner.toPerson();
  else {
    owner.toPerson("held");
    await personPresses(page);
  }
  const answer = await moving;
  // The move left no load of its own behind, which would replace the person's page once answered.
  if (page.isLoadingMainFrame()) await once(page, "did-stop-loading");
  owner.stop();
  return { answer, stays: page.getURL() === form };
}

/**
 * The page the person opens from the browser bar while the agent's page still loads, in a turn that
 * drives no tab and ends then: before their page starts to load, or once it has.
 */
async function personsPageOpens({ page, reader, form }: Host, tab: BrowserTab, starts: boolean) {
  await navigateTab(page, reader, form, { kind: "job-link" });
  const turn = new AbortController();
  const never = new URL("/never", form).href;
  const move = navigateWithin(LOAD_MS, { mayMove: () => undefined, stops: turn.signal });
  const agents = once(page, "did-start-navigation");
  const moving = outcomeOf(move(page, reader, never, { kind: "job-link" }));
  await agents;
  const persons = once(page, "did-start-navigation");
  const opens = tab.open(new URL("/links", form));
  if (starts) await persons;
  turn.abort();
  await Promise.all([opens, moving]);
  if (page.isLoadingMainFrame()) await once(page, "did-stop-loading");
  return new URL(page.getURL()).pathname;
}

/**
 * A read cancelled while it waits for a frame that never answers frees the reader for the next
 * step, and ends as cancelled, not as out of time.
 */
async function readWaitsFrame({ page, reader, form }: Host) {
  await navigateTab(page, reader, form, { kind: "job-link" });
  const starts = once(page, "did-start-navigation");
  await page.executeJavaScript(
    "document.body.append(Object.assign(document.createElement('iframe'), { src: '/never' })); 0",
  );
  await starts;
  const turn = new AbortController();
  const reading = reader.snapshot(turn.signal);
  // A read listens for the cancel from its start.
  while (getEventListeners(turn.signal, "abort").length === 0) await setImmediate();
  turn.abort();
  const next = await reader.inTurn(async () => "next");
  return { read: await reading, next };
}

/** A read of a page of links under way as the person takes the tab, and the hosts it named. */
async function readWaits({ page, reader, form }: Host) {
  await navigateTab(page, reader, new URL("/links", form).href, { kind: "job-link" });
  const owner = agentDrives(page, () => undefined);
  const reading = reader.snapshot(owner.taken);
  owner.toPerson();
  const read = await reading;
  owner.stop();
  return { read: "read" in read, hosts: reader.namedHosts().length, links: reader.links().size };
}

export async function takesOfTab(run: { page: string; result: string }): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  const { page } = tab;
  tab.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  const host = { page, reader, folder: dirname(run.result), form: run.page };
  try {
    const read = await readWaits(host);
    const taken = await everyWait(host, "take");
    const pressed = await everyWait(host, "press");
    const held = await everyWait(host, "held");
    const ended = await everyWait(host, "end");
    const moved = [await moveWaits(host, "take"), await moveWaits(host, "held")];
    const persons = [
      await personsPageOpens(host, tab, false),
      await personsPageOpens(host, tab, true),
    ];
    const framed = await readWaitsFrame(host);
    const typed = await takenAsTyped(host);
    writeFileSync(
      run.result,
      JSON.stringify({ read, taken, pressed, held, ended, moved, persons, framed, typed }),
    );
  } finally {
    await reader.close();
    window.destroy();
  }
}
