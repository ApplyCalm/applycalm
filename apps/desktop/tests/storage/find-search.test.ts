// A look that starts with the person's words: the web search, its pages, and the one they have read
// (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listLooks, setWish } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { removeSearch, renameSearch } from "@applycalm/core/searches";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import {
  CODEX,
  ENTRY,
  flowOn,
  type Given,
  judged,
  LIST,
  LISTED,
  PROVIDER,
  READ,
  SITE,
  started,
} from "./find-flow-setup.ts";

const WORDS = ["Frontend jobs in Berlin", "no agencies"];
const ASK = { search: null, wishes: WORDS };
const PAGE = { address: LIST, title: "Map jobs", why: "Lists 310 jobs" };
const OTHER = { address: "https://orchard.example.com/careers", title: "Careers", why: "" };
type Told = NonNullable<Parameters<typeof fakeHarness>[2]>;
const finds = (told?: Told) => () =>
  fakeHarness([], { finds: [[LIST], [OTHER.address]], says: JSON.stringify([PAGE, OTHER]) }, told);

void test("the person's words give a list of pages, and nothing of their profile goes along", async () => {
  const told: string[] = [];
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      finds((task) => {
        told.push(task);
        return Promise.resolve();
      }),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.search(ASK));
  const found = await look(search);
  assert.equal(found.name, "Frontend jobs in Berlin, no agencies");
  assert.deepEqual([found.stage, found.problem, found.searched], ["done", null, true]);
  assert.deepEqual(
    found.pages.map(({ address, title, why, jobs }) => ({ address, title, why, jobs })),
    [
      { ...PAGE, jobs: null },
      { ...OTHER, jobs: null },
    ],
  );
  assert.equal(told.length, 1);
  assert.match(told[0] ?? "", /Frontend jobs in Berlin/);
  assert.doesNotMatch(told[0] ?? "", /Rana|QGIS|Orchard Lane|Drew maps/);
  assert.deepEqual(seen.told, [`${search} pages 2`]);
  // Nothing opens or is read before the person says which.
  assert.deepEqual([seen.reads, seen.opened], [0, []]);
});

const LOOK = { page: "1", wishes: [], agreed: null, more: false };

void test("Look here opens the page, asks for its site once, reads it and counts its jobs", async () => {
  const list = { ...LISTED.arguments, jobs: LISTED.arguments.jobs.map(twoWishes) };
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      finds(),
      () => fakeHarness([{ ...LISTED, arguments: list }]),
      () => fakeHarness([judged(2)]),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.search(ASK));
  await look(search);
  const ask = { ...LOOK, search: String(search) };
  assert.equal((await flow.here(ask)).kind, "ask");
  assert.deepEqual([seen.opened, seen.reads], [[LIST], 0]);
  assert.equal(started(await flow.here({ ...ask, agreed: { site: SITE, to: CODEX } })), search);
  const read = await look(search);
  // The page stands open since the card, so it is not opened twice.
  assert.deepEqual(seen.opened, [LIST]);
  assert.deepEqual([read.stage, read.searched, read.jobs.length], ["done", false, 2]);
  assert.deepEqual(
    read.pages.map(({ jobs, last }) => [jobs, last]),
    [
      [2, true],
      [null, false],
    ],
  );
});

const twoWishes = <J extends object>(job: J) => ({
  ...job,
  wishes: ["yes", "unknown"].map((holds) => ({ holds, quote: "" })),
});

void test("a page that does not open or asks for a password says so, and stays not read", async () => {
  for (const [given, why] of [
    [{ opens: "notOpened" }, "notOpened"],
    [{ opens: "noTab" }, "noTab"],
    [{ opens: "away" }, "away"],
    [{ read: { refused: "signIn" } }, "signIn"],
    [{ page: { address: `https://${SITE}/login` } }, "private"],
  ] as const satisfies readonly (readonly [Given, string])[]) {
    const { flow, look } = await flowOn({ turns: [finds()], ...given });
    const search = started(await flow.search(ASK));
    await look(search);
    const ask = { ...LOOK, search: String(search), agreed: null };
    let answer = await flow.here(ask);
    if (answer.kind === "ask")
      answer = await flow.here({ ...ask, agreed: { site: SITE, to: CODEX } });
    assert.deepEqual(answer, { kind: "refused", why });
    const now = await look(search);
    assert.deepEqual([now.stage, now.pages[0]?.jobs], ["done", null]);
  }
});

const problemOf = async (given: Given) => {
  const { flow, look, seen } = await flowOn(given);
  const { stage, problem, searched, resetsAt } = await look(started(await flow.search(ASK)));
  assert.ok(searched);
  assert.deepEqual(seen.failures, []);
  return { stage, problem, resetsAt, turns: seen.turns, told: seen.told };
};
const settings = { language: "en", appearance: "system" } as const;

const said = (end: Parameters<typeof fakeHarness>[1]) =>
  problemOf({ turns: [() => fakeHarness([], end)] });

void test("a search that gives nothing says why", async () => {
  const none = { stage: "failed", resetsAt: null, turns: 1, told: ["1 cut 0"] };
  assert.deepEqual(await said({ finds: [[LIST]], says: "[]" }), {
    ...none,
    problem: "noPages",
    told: ["1 noPages 0"],
  });
  assert.deepEqual(await said({ says: "[]" }), {
    ...none,
    problem: "noResults",
    told: ["1 noPages 0"],
  });
  const cut = { finds: [[LIST]], says: JSON.stringify([PAGE]), ended: "interrupted" };
  assert.deepEqual(await said(cut), { ...none, problem: "stopped" });
  const resetsAt = "2026-12-28T06:00:00.000Z";
  const fails = new CodexTurnFailed({ message: "Usage limit", limit: { resetsAt } });
  assert.deepEqual(await said({ fails }), { ...none, problem: "usageLimit", resetsAt });
});

void test("an AI that can't search, and no internet, run no turn at all", async () => {
  const none = { stage: "failed", resetsAt: null, turns: 0, told: ["1 cut 0"] };
  for (const agent of [{ cliModel: "grok/grok-5" }, { piModel: "openai/sample" }])
    assert.deepEqual(await problemOf({ settings: { ...settings, ...agent } }), {
      ...none,
      problem: "noSearch",
    });
  assert.deepEqual(await problemOf({ offline: true }), { ...none, problem: "offline" });
});

void test(
  "Stop ends the search, and it goes on when asked again",
  { timeout: 20_000 },
  async () => {
    const { flow, look, seen } = await flowOn({
      turns: [() => fakeHarness([], { waits: true }), finds()],
    });
    const search = started(await flow.search(ASK));
    assert.deepEqual(await flow.search(ASK), { kind: "busy", search: String(search) });
    await flow.stop(String(search));
    const stopped = await look(search);
    assert.deepEqual([stopped.stage, stopped.searched], ["stopped", true]);
    assert.deepEqual(seen.told, [], "one the person stopped is no news");
    assert.equal(started(await flow.search({ search: String(search), wishes: [] })), search);
    assert.equal((await look(search)).pages.length, 2);
  },
);

void test("new words change the search and the name it had from the old ones", async () => {
  const { flow, look, workspace } = await flowOn({ turns: [finds()] });
  const search = started(await flow.search(ASK));
  await look(search);
  const again = { search: String(search), wishes: ["وظائف واجهات", "القاهرة"] };
  await flow.search(again);
  const changed = await look(search);
  assert.equal(changed.name, "وظائف واجهات، القاهرة");
  assert.deepEqual(
    changed.wishes.map(({ text }) => text),
    again.wishes,
  );
  // The name with a site joined, as beside another search of one name, is ours to change too.
  await flow.here({ ...LOOK, search: String(search), agreed: { site: SITE, to: CODEX } });
  await look(search);
  await workspace(renameSearch(search, `وظائف واجهات، القاهرة · ${SITE}`));
  await flow.search({ ...again, wishes: ["Oslo"] });
  assert.equal((await look(search)).name, "Oslo");
  await workspace(renameSearch(search, "Mine"));
  await flow.search({ ...again, wishes: ["Leeds"] });
  assert.equal((await look(search)).name, "Mine");
  assert.equal((await workspace(listLooks)).length, 1);
});

void test("with nothing to look for no search runs, and none is saved", async () => {
  const { flow, look, workspace, seen } = await flowOn({ turns: [finds()] });
  const none = { kind: "refused", why: "noWords" };
  assert.deepEqual(await flow.search({ search: null, wishes: [] }), none);
  assert.equal((await workspace(listLooks)).length, 0);
  const search = started(await flow.search({ search: null, wishes: ["Maps"] }));
  await look(search);
  await workspace(setWish(search, "Maps", false));
  assert.deepEqual(await flow.search({ search: String(search), wishes: [] }), none);
  assert.equal(seen.turns, 1);
});

const asks = (confirmed: ConfirmedProvider | undefined) =>
  confirmed === undefined
    ? fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) })
    : finds()();

void test("a yes to the provider lets the search go on", async () => {
  const { flow, look } = await flowOn({ turns: [asks] });
  const search = started(await flow.search(ASK));
  const waits = await look(search);
  assert.deepEqual([waits.stage, waits.searched], ["stopped", true]);
  assert.deepEqual(flow.asks(search), { places: PROVIDER.address, eachTime: false });
  await flow.confirm(String(search));
  assert.equal((await look(search)).pages.length, 2);
});

void test("a search removed while the web is searched for it ends with no error", async () => {
  const { flow, workspace, seen } = await flowOn({
    turns: [
      finds(async () => {
        await workspace(removeSearch(1));
      }),
    ],
  });
  started(await flow.search(ASK));
  await flow.settled();
  assert.deepEqual(seen.failures, []);
  assert.equal((await workspace(listLooks)).length, 0);
});

void test("a page read by itself is not one of a search's list", async () => {
  assert.ok("page" in READ);
  const { flow, look } = await flowOn({ turns: [finds()], profile: false });
  const search = started(await flow.search(ASK));
  await look(search);
  const ask = { ...LOOK, search: String(search), page: "99" };
  assert.deepEqual(await flow.here(ask), { kind: "refused", why: "notOpened" });
});
