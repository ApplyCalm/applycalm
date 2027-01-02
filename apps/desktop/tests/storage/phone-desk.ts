// Phone access inside the main process for the tests: a scripted phone on a real socket, a real
// workspace and real settings. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import type { PagesHand } from "@applycalm/core/attention";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import type { Asker } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import type { AtServer } from "../../src/main/meeting-line.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import { PhoneAccess } from "../../src/main/phone-access.ts";
import { callsListed, PhoneCalls } from "../../src/main/phone-calls.ts";
import { type LiveApp, PhoneLive } from "../../src/main/phone-live.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { PairingShown } from "../../src/shared/phones.ts";
import type { WaitingLine } from "../../src/shared/waiting-line.ts";
import { hearsPast, inTime, scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { testFolder } from "./folder.ts";

/** Serves `channel` as `handle` in ipc.ts does for the app. */
export function serve<T>(
  calls: PhoneCalls,
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => unknown,
): void {
  const handler = checkedHandler(input, run);
  calls.serve(channel, (raw, asker) => handler(true, raw, asker));
}

const desks: PhoneAccess[] = [];
// A test that fails before its own quit must not keep the run open.
after(() => Promise.all(desks.map((access) => access.quit())));
/** What the browser and the settings say of the tabs, with no page behind any of them. */
interface Tabs {
  tabs: ReturnType<LiveApp["tabs"]>;
  ownSetup: boolean;
}

/** What the app's turns say of the line, with none under way until a test says so. */
interface Turns {
  line: WaitingLine;
  /** What is new in the searches for jobs. `listChanged` tells of a change. */
  newJobs: NeedsYou["newJobs"];
  /** How often it was read. */
  newJobsRead: number;
  /** How far the import of a CV is. */
  cvImport: NeedsYou["cvImport"];
  readonly busy: Set<number>;
  /** The applications whose tab the person has since its last turn, and how they came to it. */
  readonly page: Map<number, PagesHand>;
  removed: (phone: number) => Promise<void>;
}

/** The app around the live tab as `tabs` has it. A page needs Electron (phone-seat.e2e.ts). */
export const liveWith = (tabs: Tabs) =>
  new PhoneLive({
    tabs: () => tabs.tabs,
    pageOf: () => undefined,
    show: () => undefined,
    move: async () => undefined,
    sizeFor: () => undefined,
    points: () => false,
    activity: () => "idle",
    takeControl: async () => undefined,
    ownSetup: () => tabs.ownSetup,
    watchTab: () => assert.fail("There is no page to watch"),
  });

/** The turns of a test, none of which works until it says so, and the moment a next step stands. */
function quietTurns(workspace: Workspace, changed: (application: number) => void) {
  const nobody: WaitingLine = { running: [], pages: 0, entries: [] };
  const turns: Turns = {
    line: nobody,
    newJobs: undefined,
    newJobsRead: 0,
    cvImport: undefined,
    busy: new Set(),
    page: new Map(),
    removed: async () => undefined,
  };
  const moments: (() => void)[] = [];
  const options = {
    waits: waitsNow({
      workspace,
      busy: (application) => turns.busy.has(application),
      page: (application) => turns.page.get(application),
      later: (then) => moments.push(then),
      changed,
    }),
    line: async () => turns.line,
    newJobs: async () => {
      turns.newJobsRead += 1;
      return turns.newJobs;
    },
    cvImport: () => turns.cvImport,
    removed: (phone: number) => turns.removed(phone),
  };
  const moment = () => {
    for (const then of moments.splice(0)) then();
  };
  return { turns, moment, options };
}

const root = testFolder("phone-desk");
export const HERE = "127.0.0.1";

export interface Desk {
  readonly access: PhoneAccess;
  readonly data: string;
  readonly workspace: Workspace;
  /** What a phone may call. A test serves the calls it needs, as ipc.ts does for the app. */
  readonly calls: PhoneCalls;
  /** The tabs and the own setup as the app has them. `tabsChanged` tells of a change. */
  readonly live: Tabs;
  /** The turns as the app has them. `jobChanged` tells of a change. */
  readonly turns: Turns;
  /** Lets the moment pass that a next step has to stand still for. */
  readonly moment: () => void;
  /** Makes each use of the workspace wait from now on, until what it answers is called. */
  readonly holdWorkspace: () => () => void;
  /** Ends a wait a test began and did not end, as it failed first. */
  readonly letGo: () => void;
  /** How often the page was told to read again. */
  readonly told: () => number;
  readonly faults: unknown[];
  /** The view once `fits` says it is the one looked for. */
  readonly until: <T>(
    fits: (view: Awaited<ReturnType<PhoneAccess["view"]>>) => T | undefined,
  ) => Promise<T>;
  addresses: readonly string[];
}

/** A build that knows no server of ApplyCalm's own (phone-notices-desk.ts has one). */
const NO_SERVER = { calls: callsListed(false), notices: async () => new Map() };

/** A store of which a test can hold back every answer. */
function holdable(workspace: Workspace) {
  let hold = Promise.withResolvers<void>();
  hold.resolve();
  const held: Workspace = async (effect) => {
    await hold.promise;
    return workspace(effect);
  };
  const holdWorkspace = () => {
    hold = Promise.withResolvers();
    return hold.resolve;
  };
  return { held, holdWorkspace, letGo: () => hold.resolve() };
}

/** One start of the app on the folder `data`, in a build that knows `server` where one is given. */
export async function deskOn(
  data = mkdtempSync(join(root, "data-")),
  server?: AtServer,
): Promise<Desk> {
  const file = join(data, "settings.json");
  const { settings } = await readSettings(file, ["en"]);
  const workspace = openWorkspace(join(data, "workspace"));
  const calls = new PhoneCalls();
  const faults: unknown[] = [];
  const live: Tabs = { tabs: [], ownSetup: false };
  let news = Promise.withResolvers<void>();
  let told = 0;
  const { held, holdWorkspace, letGo } = holdable(workspace);
  const quiet = quietTurns(held, (application) => access.jobChanged(application));
  const access = new PhoneAccess({
    data,
    host: hostname(),
    workspace: held,
    ...quiet.options,
    settings: settingsKeeper(file, settings),
    addresses: () => desk.addresses,
    makeCall: (call, caller) => calls.make(call, caller, { workspace, waits: quiet.options.waits }),
    live: liveWith(live),
    ...NO_SERVER,
    server,
    changed: () => {
      told += 1;
      news.resolve();
      news = Promise.withResolvers();
    },
    failed: (error) => faults.push(error),
  });
  desks.push(access);
  const desk: Desk = {
    access,
    data,
    workspace,
    calls,
    live,
    turns: quiet.turns,
    moment: quiet.moment,
    holdWorkspace,
    letGo,
    told: () => told,
    faults,
    addresses: [HERE],
    until: async (fits) => {
      for (;;) {
        const { promise } = news;
        const found = fits(await access.view());
        if (found !== undefined) return found;
        await inTime(promise);
      }
    },
  };
  return desk;
}

/** Runs `body` with Phone access on, and quits after it. */
export async function withPhones(
  body: (desk: Desk) => Promise<void>,
  server?: AtServer,
): Promise<void> {
  const desk = await deskOn(undefined, server);
  try {
    await desk.access.turn(true);
    await body(desk);
    assert.deepEqual(desk.faults, []);
  } finally {
    desk.letGo();
    await desk.access.quit();
  }
}

export const shows =
  (state: PairingShown["state"]) =>
  ({ pairing }: { readonly pairing: PairingShown | null }) =>
    pairing?.state === state ? pairing : undefined;

export async function newInvite({ access, until }: Desk): Promise<Invite> {
  await access.showCode();
  const shown = await until(shows("code"));
  assert.ok("text" in shown);
  const invite = readInvite(shown.text);
  assert.ok(invite !== undefined);
  return invite;
}

export async function asking({ until }: Desk) {
  const shown = await until(shows("asking"));
  assert.ok("ask" in shown);
  return shown;
}

/** Waits until `phone` hears that it is allowed, and then that nothing waits on the person. */
export async function isAllowed(phone: ScriptedPhone) {
  const allowed = await hearsPast("digits", phone);
  assert.ok(allowed.type === "pair" && allowed.state === "allowed", JSON.stringify(allowed));
  assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [] });
  return allowed;
}

/** Pairs a phone called `name`, up to where the person has pressed Allow and it heard so. */
export async function paired(desk: Desk, name: string) {
  const invite = await newInvite(desk);
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask(name);
  const { ask, ...question } = await asking(desk);
  const { digits } = question;
  assert.deepEqual(question, { state: "asking", name, digits });
  assert.deepEqual(await phone.next(), { type: "pair", state: "waiting", digits });
  await desk.access.answer(ask, true);
  const { hosts, port } = await isAllowed(phone);
  assert.deepEqual([hosts, port], [invite.hosts, invite.port]);
  return { phone, invite };
}

const REFUSED = { type: "pair", state: "refused" };
export const isRefused = async (phone: ScriptedPhone) => {
  assert.deepEqual(await phone.next(), REFUSED);
  assert.deepEqual(await phone.next(), { type: "closed" });
};
