// Phone access inside the main process for the tests: a scripted phone on a real socket, a real
// workspace and real settings. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { after } from "node:test";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { PhoneAccess } from "../../src/main/phone-access.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { PairingShown } from "../../src/shared/phones.ts";
import { inTime, scriptedPhone } from "../scripted-phone.ts";
import { testFolder } from "./folder.ts";

const desks: PhoneAccess[] = [];
// A test that fails before its own quit must not keep the run open.
after(() => Promise.all(desks.map((access) => access.quit())));
const root = testFolder("phone-desk");
export const HERE = "127.0.0.1";

export interface Desk {
  readonly access: PhoneAccess;
  readonly data: string;
  readonly workspace: Workspace;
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

/** One start of the app on the folder `data`. */
export async function deskOn(data = mkdtempSync(join(root, "data-"))): Promise<Desk> {
  const file = join(data, "settings.json");
  const { settings } = await readSettings(file, ["en"]);
  const workspace = openWorkspace(join(data, "workspace"));
  const faults: unknown[] = [];
  let news = Promise.withResolvers<void>();
  let told = 0;
  let hold = Promise.withResolvers<void>();
  hold.resolve();
  const access = new PhoneAccess({
    data,
    workspace: async (effect) => {
      await hold.promise;
      return workspace(effect);
    },
    settings: settingsKeeper(file, settings),
    addresses: () => desk.addresses,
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
    holdWorkspace: () => {
      hold = Promise.withResolvers();
      return hold.resolve;
    },
    letGo: () => hold.resolve(),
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
export async function withPhones(body: (desk: Desk) => Promise<void>): Promise<void> {
  const desk = await deskOn();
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
  const place = { hosts: invite.hosts, port: invite.port };
  assert.deepEqual(await phone.next(), { type: "pair", state: "allowed", ...place });
  return { phone, invite };
}

const REFUSED = { type: "pair", state: "refused" };
export const isRefused = async (phone: ReturnType<typeof scriptedPhone>) => {
  assert.deepEqual(await phone.next(), REFUSED);
  assert.deepEqual(await phone.next(), { type: "closed" });
};
