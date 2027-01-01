// Two setups of one provider never answer for each other. Stand-in tools and made-up data only.
import { deepEqual, equal, ok, throws } from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { cliCatalog } from "../../src/main/cli-catalog.ts";
import { runCounts } from "../../src/main/cli-runs.ts";
import { AccountRemoved } from "../../src/main/codex-accounts.ts";
import { heardLimits } from "../../src/main/heard-limits.ts";
import { toolTold } from "../../src/main/known-entries.ts";
import { ownTools } from "../../src/main/own-tools.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { providerSignIns } from "../../src/main/provider-sign-ins.ts";
import { agentUsed, knownStop, runAgent, setupOf } from "../../src/main/run-agent.ts";
import type { ProviderSignInPage } from "../../src/shared/providers.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { computer, grok, names, tool } from "./known-computer.ts";
import { toolsOf } from "./tools-of.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-setups-apart-"));
after(() => rmSync(root, { recursive: true, force: true }));
const FIRST: Settings = { language: "en", appearance: "system" };
const WORK = "grok-11111111-1111-4111-8111-111111111111";
const SIDE = "grok-22222222-2222-4222-8222-222222222222";
const NAMED = [
  { id: WORK, name: "Work" },
  { id: SIDE, name: "Side" },
];

/** A provider's own Grok Build, and the setup Work with one of its own at another place. */
function twoTools(name: string) {
  const [own, work] = [join(root, name, "bin"), join(root, name, "work")];
  const runsDir = join(root, name, "runs");
  for (const folder of [own, work, runsDir]) mkdirSync(folder, { recursive: true });
  plantCli(own, "grok");
  const path = plantCli(work, "grok");
  const settings: Settings = { ...FIRST, setups: [{ id: WORK, name: "Work", tool: { path } }] };
  let now = settings;
  const roots = { path: "", home: "", providerRoot: join(root, name), platform: "darwin" } as const;
  return {
    own,
    work,
    settings,
    removeWork: () => {
      now = FIRST;
    },
    services: {
      searchRoots: searchRoots(roots),
      tools: toolsOf({ PATH: process.env["PATH"] ?? "" }, () => now),
      runsDir,
    },
  };
}

void test("a setup starts with its own fields, and its provider's path alone stands in for its own", () => {
  const secrets = { of: () => ({}), open: (key: string, name: string) => `${key} ${name}` };
  const settings: Settings = {
    ...FIRST,
    tools: { grok: { path: "/own/grok", home: "/own/home", args: "--own" } },
    setups: [
      { id: WORK, name: "Work", tool: { variables: [{ name: "MADE_UP", sensitive: true }] } },
      { id: SIDE, name: "Side", tool: { path: "/side/grok", home: "/side/home" } },
    ],
  };
  const env = { PATH: "/bin" };
  const tools = ownTools({
    env,
    settings: () => settings,
    secrets: { ...secrets, now: () => secrets },
    platform: "darwin",
  });
  const [work, side] = [tools.for(WORK), tools.for(SIDE)];
  deepEqual([work.path("grok"), side.path("grok")], ["/own/grok", "/side/grok"]);
  deepEqual(work.placed("grok"), env);
  deepEqual(work.typed("grok"), { args: [], variables: { MADE_UP: `${WORK} MADE_UP` } });
  equal(side.placed("grok")["GROK_HOME"], "/side/home");
  deepEqual(side.typed("grok"), { args: [], variables: {} });
  // Another provider reads as its own through any setup.
  equal(work.path("claude"), null);
  equal(tools.placed("grok")["GROK_HOME"], "/own/home");
});

void test("a removed setup reads as nobody's, and never as its provider's own", () => {
  let settings: Settings = { ...FIRST, tools: { grok: { path: "/own/grok" } }, setups: NAMED };
  const tools = toolsOf({}, () => settings);
  const [work, before] = [tools.for(WORK), tools.now().for(WORK)];
  equal(work.holds(), true);
  settings = { ...settings, setups: [] };
  equal(work.holds(), false);
  for (const read of [
    work.path,
    work.home,
    work.placed,
    work.typed,
    work.variables,
    work.anyTyped,
    work.mark,
  ])
    throws(() => read("grok"), AccountRemoved);
  // Another provider reads as its own, and a reading from before keeps what it read.
  equal(work.path("claude"), null);
  equal(before.path("grok"), "/own/grok");
  equal(tools.for(null).holds(), true);
});

void test("a removed setup signs nobody in or out, and lists no models", async () => {
  const { own, services, removeWork } = twoTools("removed");
  const changed: (readonly unknown[])[] = [];
  const catalogs = cliCatalog();
  const signIns = providerSignIns({
    ...services,
    cliCatalog: catalogs,
    runs: runCounts(),
    closed: new AbortController().signal,
    open: () => Promise.resolve(true),
    tell: () => {},
    signInChanged: (...whose) => Promise.resolve(void changed.push(whose)),
  });
  removeWork();
  equal(await signIns.signOut(WORK), "failed");
  equal(existsSync(join(own, "grok-signed-out")), false);
  equal(await signIns.run({ provider: "grok", account: WORK }), "failed");
  deepEqual(changed, []);
  const { signal } = new AbortController();
  const asked = { provider: "grok", account: WORK } as const;
  deepEqual(await catalogs.read(services, signal, asked), { state: "failed", models: [] });
});

void test("each setup's tool is asked for its own models", { timeout: 20_000 }, async () => {
  const { work, services, settings } = twoTools("models");
  writeFileSync(join(work, "models"), "  * grok-work\n");
  const catalogs = cliCatalog();
  const { signal } = new AbortController();
  const listed = async (account?: string) => {
    const asked = { provider: "grok", ...(account === undefined ? {} : { account }) } as const;
    const { models } = await catalogs.read(services, signal, asked);
    return models.map(({ id }) => id);
  };
  const lists = await Promise.all([listed(), listed(WORK)]);
  deepEqual(lists, [["grok/grok-one", "grok/grok-two"], ["grok/grok-work"]]);
  equal(catalogs.listed("grok/grok-work"), false);
  equal(catalogs.listed("grok/grok-work", WORK), true);
  deepEqual(catalogs.levels("grok/grok-one"), ["high", "low"]);
  equal(catalogs.levels("grok/grok-one", WORK), undefined);
  deepEqual(catalogs.found(services, settings), ["grok"]);
});

void test("a setup signs in with its own tool, and the provider's own stays signed out", async () => {
  const { own, work, services } = twoTools("sign-in");
  for (const folder of [own, work]) writeFileSync(join(folder, "grok-signed-out"), "");
  const pages: ProviderSignInPage[] = [];
  const changed: (readonly unknown[])[] = [];
  const catalogs = cliCatalog();
  const signIns = providerSignIns({
    ...services,
    cliCatalog: catalogs,
    runs: runCounts(),
    closed: new AbortController().signal,
    open: () => Promise.resolve(true),
    tell: (page) => {
      pages.push(page);
      writeFileSync(join(work, "let-in"), "");
    },
    signInChanged: (...whose) => Promise.resolve(void changed.push(whose)),
  });
  equal(await signIns.run({ provider: "grok", account: WORK }), "signedIn");
  ok(
    pages.length > 0 &&
      pages.every(({ provider, account }) => provider + account === "grok" + WORK),
  );
  deepEqual(changed, [
    ["grok", WORK, "signedOut"],
    ["grok", WORK, "confirmed"],
  ]);
  const { signal } = new AbortController();
  const read = (asked: { account?: string }) =>
    catalogs.read(services, signal, { provider: "grok", ...asked });
  equal((await read({ account: WORK })).state, "models");
  equal((await read({})).state, "signedOut");
  equal(await signIns.signOut(WORK), "signedOut");
});

void test("a run takes the picked setup, or the one Settings name, and stops where it is gone", () => {
  const settings: Settings = {
    ...FIRST,
    setups: NAMED,
    cliModel: "grok/grok-one",
    agentSetup: WORK,
  };
  const used = agentUsed(runAgent(root, settings, undefined));
  deepEqual([used.cli, used.account, used.accountName], ["grok", WORK, "Work"]);
  const pick = {
    cliModel: "grok/grok-two",
    account: SIDE,
    model: null,
    effort: null,
    serviceTier: null,
  } as const;
  deepEqual(setupOf(runAgent(root, settings, pick)), { cliModel: "grok/grok-two", account: SIDE });
  const own = runAgent(root, settings, { ...pick, account: null });
  deepEqual(setupOf(own), { cliModel: "grok/grok-two" });
  equal(knownStop(own, undefined), undefined);
  const removed = runAgent(root, { ...settings, setups: [] }, pick);
  deepEqual([removed.account, removed.removed], [SIDE, true]);
  ok(knownStop(removed, undefined) instanceof AccountRemoved);
  equal(runAgent(root, { ...settings, setups: [] }, undefined).account, null);
});

void test("the limits of each setup are its own, and go with it", () => {
  const heard = heardLimits(() => 0);
  const windows = [{ minutes: 300, usedPercent: 82 }];
  heard.hears({ provider: "grok", home: WORK }, windows);
  const told = {
    provider: "grok",
    windows: [{ ...windows[0], heardAt: new Date(0).toISOString() }],
  };
  deepEqual(heard.listed(root, { ...FIRST, setups: NAMED }), [{ ...told, account: WORK }]);
  deepEqual(heard.listed(root, FIRST), []);
});

void test("the last answers of a setup are kept beside its provider's, and go with it", () => {
  const { start, change, homes } = computer("setups");
  change({ setups: [{ id: WORK, name: "Work", tool: { home: homes.work } }] });
  const store = start();
  store.asking("grok")(grok);
  store.asking("grok", WORK)({ ...grok, account: WORK });
  toolTold(store, "grok", WORK)({ ...tool("grok"), account: WORK });
  deepEqual(names(start()), ["models grok", "models grok", "tool grok"]);
  // Another folder is another sign-in, of that setup alone.
  change({ setups: [{ id: WORK, name: "Work", tool: { home: homes.side } }] });
  deepEqual(names(start()), ["models grok"]);
  store.accountGone(WORK);
  deepEqual(store.now(), [grok]);
});
