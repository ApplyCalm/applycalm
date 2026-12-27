// A look that starts with the person's words: the web search, its pages, and the one they have read
// (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { agreeToSite, listLooks, setWish } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { removeSearch, renameSearch } from "@applycalm/core/searches";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { type ShownAgent, shownAgentOf } from "../../src/shared/shown-agent.ts";
import {
  CODEX,
  ENTRY,
  flowOn,
  type Given,
  judged,
  LIST,
  LISTED,
  PROVIDER,
  SITE,
  started,
} from "./find-flow-setup.ts";

const WORDS = ["Frontend jobs in Berlin", "no agencies"];
const ASK = { search: null, wishes: WORDS, to: CODEX };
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

void test("Read its jobs opens the page, asks for its site once, reads it and counts its jobs", async () => {
  const { flow, look, workspace, seen } = await flowOn({
    turns: [finds(), lists, () => fakeHarness([judged(2)])],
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
      [null, false],
      [2, true],
    ],
  );
});

/** The turn that reads a list, with an answer to each of the two wishes. */
function lists() {
  const wishes = ["yes", "unknown"].map((holds) => ({ holds, quote: "" }));
  const jobs = LISTED.arguments.jobs.map((job) => ({ ...job, wishes }));
  return fakeHarness([{ ...LISTED, arguments: { ...LISTED.arguments, jobs } }]);
}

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

const problemOf = async (given: Given, to: ShownAgent = CODEX) => {
  const { flow, look, seen } = await flowOn(given);
  const search = started(await flow.search({ ...ASK, to }));
  const { stage, problem, searched, resetsAt } = await look(search);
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
    assert.deepEqual(
      await problemOf({ settings: { ...settings, ...agent } }, shownAgentOf(agent)),
      { ...none, problem: "noSearch" },
    );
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
    assert.equal(
      started(await flow.search({ ...ASK, search: String(search), wishes: [] })),
      search,
    );
    assert.equal((await look(search)).pages.length, 2);
  },
);

void test("new words change the search and the name it had from the old ones", async () => {
  const { flow, look, workspace } = await flowOn({ turns: [finds()] });
  const search = started(await flow.search(ASK));
  await look(search);
  const again = { ...ASK, search: String(search), wishes: ["وظائف واجهات", "القاهرة"] };
  await flow.search(again);
  const changed = await look(search);
  assert.equal(changed.name, "وظائف واجهات، القاهرة");
  assert.deepEqual(
    changed.wishes.map(({ text }) => text),
    again.wishes,
  );
  // The name with a site joined, as beside another search of one name, is ours to change too.
  await flow.here({
    ...LOOK,
    page: null,
    search: String(search),
    agreed: { site: SITE, to: CODEX },
  });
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
  assert.deepEqual(await flow.search({ ...ASK, search: null, wishes: [] }), none);
  assert.equal((await workspace(listLooks)).length, 0);
  const search = started(await flow.search({ ...ASK, search: null, wishes: ["Maps"] }));
  await look(search);
  await workspace(setWish(search, "Maps", false));
  assert.deepEqual(await flow.search({ ...ASK, search: String(search), wishes: [] }), none);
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

/** A search with its pages, whose site the person said yes to. */
async function withPages(given: Given = {}) {
  const on = await flowOn({ turns: [finds()], profile: false, ...given });
  await on.workspace(agreeToSite(SITE));
  const search = started(await on.flow.search(ASK));
  await on.look(search);
  return { ...on, search, ask: { ...LOOK, search: String(search) } };
}
const JOB = `https://${SITE}/job/7`;
const away = { kind: "refused", why: "away" };

void test("a page the person goes to while a listed one is read is never sent", async () => {
  // They click a job of the same site, or type another address, before or during the read.
  for (const [address, at] of [
    [JOB, 1],
    ["https://social.example.com/feed", 1],
    [JOB, 2],
  ] as const) {
    const { flow, look, seen, search, ask } = await withPages({
      atRead: (now) => {
        if (now.reads === at) now.address = address;
      },
    });
    assert.deepEqual(await flow.here(ask), away);
    const { pages, jobs, stage } = await look(search);
    assert.deepEqual([seen.turns, pages[0]?.jobs, jobs.length, stage], [1, null, 0, "done"]);
    assert.equal(seen.held, 0);
  }
});

void test("a yes to a site's card reads the listed page alone, and no page gone to since", async () => {
  const { flow, look, seen } = await flowOn({ turns: [finds()], profile: false });
  const search = started(await flow.search(ASK));
  await look(search);
  const ask = { ...LOOK, search: String(search) };
  const yes = { ...ask, agreed: { site: SITE, to: CODEX } };
  assert.equal((await flow.here(ask)).kind, "ask");
  seen.address = JOB;
  assert.deepEqual(await flow.here(yes), away);
  assert.deepEqual([seen.reads, seen.turns], [0, 1]);
  // Nor does a yes for a page nobody opened, as one of another row.
  seen.address = undefined;
  assert.equal((await flow.here(ask)).kind, "ask");
  assert.deepEqual(await flow.here({ ...yes, page: "2" }), away);
});

void test(
  "Stop and a quit end a page that never opens, and no press waits behind it",
  { timeout: 20_000 },
  async () => {
    const never = new Promise(() => {});
    for (const end of ["stop", "quit"] as const) {
      const { flow, seen, search, ask } = await withPages({ opening: never });
      const press = flow.here(ask);
      const busy = { kind: "busy", search: String(search) };
      assert.deepEqual(await flow.here({ ...ask, page: "2" }), busy);
      assert.deepEqual(await flow.search({ ...ASK, search: String(search) }), busy);
      await flow[end](String(search));
      assert.deepEqual(await press, { kind: "refused", why: "cancelled" });
      assert.deepEqual([seen.reads, seen.held], [0, 0]);
    }
  },
);

void test("a listed page of no search, of one that is gone or not listed does not open", async () => {
  const { flow, workspace, seen, search, ask } = await withPages();
  const notOpened = { kind: "refused", why: "notOpened" };
  assert.deepEqual(await flow.here({ ...ask, page: "99" }), notOpened);
  assert.deepEqual(await flow.here({ ...ask, search: null }), notOpened);
  await workspace(removeSearch(search));
  assert.deepEqual(await flow.here(ask), notOpened);
  assert.deepEqual([seen.opened, seen.failures], [[], []]);
});

void test("a page that asks to sign in says so before any card, and counts once it is read there", async () => {
  const BOARD = "https://board.example.com/jobs";
  for (const [address, tab, counts] of [
    [`https://${SITE}/jobs/all`, undefined, true],
    // The site they signed in at may lead to a list of its own.
    [`https://${SITE}/jobs/all`, {}, false],
    [BOARD, undefined, false],
  ] as const) {
    let locked = true;
    const { flow, look, seen, workspace } = await flowOn({
      turns: [finds(), lists],
      profile: false,
      page: { asksSignIn: () => Promise.resolve(locked) },
    });
    const search = started(await flow.search(ASK));
    await look(search);
    const ask = { ...LOOK, search: String(search) };
    assert.deepEqual(await flow.here(ask), { kind: "refused", why: "signIn" });
    const signIns = (await look(search)).pages.map(({ signIn }) => signIn);
    assert.deepEqual([signIns, seen.reads, seen.turns], [[true, false], 0, 1]);
    // They sign in, and press Find jobs here on the list the site leads to.
    locked = false;
    seen.address = address;
    seen.tab = tab;
    await workspace(agreeToSite(new URL(address).host));
    started(await flow.here({ ...ask, page: null }));
    const row = (await look(search)).pages.find((page) => page.address === LIST);
    assert.deepEqual([row?.last, row?.signIn], [counts, !counts]);
  }
});

void test("a second search tells of its new pages alone, and says when it has none", async () => {
  const third = { address: "https://saffron.example.com/jobs", title: "Saffron", why: "" };
  const more = { finds: [[LIST], [third.address]], says: JSON.stringify([PAGE, third]) };
  const { flow, look, seen } = await flowOn({
    turns: [finds(), () => fakeHarness([], more)],
  });
  const search = started(await flow.search(ASK));
  await look(search);
  const again = { ...ASK, search: String(search), wishes: [] };
  await flow.search(again);
  assert.equal((await look(search)).stage, "done");
  await flow.search(again);
  const { stage, problem, pages } = await look(search);
  assert.deepEqual([stage, problem, pages.length], ["failed", "noPages", 2]);
  assert.deepEqual(seen.told, ["1 pages 2", "1 pages 1", "1 noPages 0"]);
});

void test("the words go to no other AI than the page named", async () => {
  const { flow, workspace, settings: kept, seen } = await flowOn({ turns: [finds()] });
  await kept.edit((now) => ({ ...now, cliModel: "claude/opus" }));
  assert.deepEqual(await flow.search(ASK), { kind: "refused", why: "agentChanged" });
  assert.deepEqual([seen.turns, (await workspace(listLooks)).length], [0, 0]);
});

void test("a yes to the provider sends nothing once there is nothing to look for", async () => {
  const { flow, look, workspace, seen } = await flowOn({ turns: [asks] });
  const search = started(await flow.search(ASK));
  await look(search);
  for (const word of WORDS) await workspace(setWish(search, word, false));
  assert.deepEqual(await flow.confirm(String(search)), { kind: "refused", why: "noWords" });
  assert.equal(seen.turns, 1);
  // The question stands, so the search goes on once they put one back.
  await workspace(setWish(search, WORDS[0] ?? "", true));
  await flow.confirm(String(search));
  assert.equal((await look(search)).pages.length, 2);
});

void test("a page the person opened by themselves counts for no row of the list", async () => {
  const { flow, look, seen, search } = await withPages();
  seen.address = `https://${SITE}/other-list`;
  const own = { ...LOOK, page: null, search: String(search) };
  assert.equal(started(await flow.here(own)), search);
  const { pages, pageUrl } = await look(search);
  assert.equal(pageUrl, seen.address);
  assert.deepEqual(
    pages.map(({ readAt, last }) => [readAt, last]),
    [
      [null, false],
      [null, false],
    ],
  );
});
