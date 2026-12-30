// The presses around a web search's pages that meet something on their way: a sign-in, a Stop, a
// change of what the person looks for or of the AI, and a search that is removed (ARCHITECTURE
// §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { listLooks, setWish } from "@applycalm/core/job-looks";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Settings } from "../../src/shared/settings.ts";
import { flowOn, PROVIDER, SITE, started } from "./find-flow-setup.ts";
import { ASK, finds, lists, LOOK, searchedFor, WORDS } from "./find-pages-setup.ts";

const refused = (why: string) => ({ kind: "refused", why });
const LOGIN = `https://${SITE}/login`;

void test("a listed page sent on to a sign-in says so, and nothing of it is read or sent", async () => {
  // Many a site draws its fields a moment after it has loaded.
  for (const asksAt of [1, 2]) {
    let asked = 0;
    const asksSignIn = () => {
      asked += 1;
      return Promise.resolve(asked >= asksAt);
    };
    const { flow, look, seen, search, ask } = await searchedFor({
      turns: [finds(), lists],
      page: { address: LOGIN, asksSignIn },
    });
    assert.deepEqual(await flow.here(ask), refused("signIn"));
    const { pages, jobs } = await look(search);
    assert.deepEqual(
      pages.map(({ signIn }) => signIn),
      [true, false],
    );
    assert.deepEqual([seen.reads, seen.turns, seen.held, jobs.length], [0, 1, 0, 0]);
    // The person's own press there says the same, and reads as little.
    assert.deepEqual(await flow.here({ ...ask, page: null }), refused("signIn"));
    assert.deepEqual([seen.reads, seen.turns], [0, 1]);
  }
});

void test("a private page that asks for no password stays private, and is not read", async () => {
  const { flow, look, seen, search, ask } = await searchedFor({
    page: { address: `https://${SITE}/messages` },
  });
  assert.deepEqual(await flow.here(ask), refused("private"));
  assert.deepEqual([seen.reads, seen.turns], [0, 1]);
  assert.equal((await look(search)).pages[0]?.signIn, false);
});

void test("Cancel, or a move away, while the page is asked for a password shows no card", async () => {
  for (const why of ["cancelled", "away"] as const) {
    for (const asks of [true, false]) {
      const on: Awaited<ReturnType<typeof searchedFor>> = await searchedFor({
        page: {
          asksSignIn: () => {
            if (why === "cancelled") void on.flow.stop("1");
            else on.seen.address = `https://${SITE}/job/7`;
            return Promise.resolve(asks);
          },
        },
      });
      assert.deepEqual(await on.flow.here(on.ask), refused(why));
      assert.equal(on.seen.held, 0);
      assert.equal((await on.look(on.search)).pages[0]?.signIn, false);
    }
  }
});

void test("a site's card holds for its page alone, and until another one shows", async () => {
  const { flow, seen, search, ask } = await searchedFor();
  const row = { search: String(search), page: LOOK.page };
  assert.equal(flow.holds(row), false);
  assert.equal((await flow.here(ask)).kind, "ask");
  assert.deepEqual([flow.holds(row), flow.holds({ ...row, page: "2" })], [true, false]);
  seen.address = `https://${SITE}/job/7`;
  assert.equal(flow.holds(row), false);
});

void test("the tab that asked for a password is the one the page counts in", async () => {
  let asks = true;
  const other = {};
  const on: Awaited<ReturnType<typeof searchedFor>> = await searchedFor({
    turns: [finds(), lists],
    page: {
      asksSignIn: () => {
        // The person looks at another tab as the answer comes.
        if (asks) on.seen.tab = other;
        return Promise.resolve(asks);
      },
    },
  });
  assert.deepEqual(await on.flow.here(on.ask), refused("signIn"));
  asks = false;
  on.seen.tab = undefined;
  on.seen.address = `https://${SITE}/jobs/all`;
  const own = { ...on.ask, page: null };
  const card = await on.flow.here(own);
  assert.equal(card.kind, "ask");
  started(await on.flow.here({ ...own, agreed: { site: SITE, to: ASK.to } }));
  const row = (await on.look(on.search)).pages.find(({ last }) => last);
  assert.equal(row?.id, Number(LOOK.page));
});

void test(
  "removing a search ends the AI at work on it, and the next one starts",
  { timeout: 20_000 },
  async () => {
    const { flow, look, workspace, seen } = await flowOn({
      turns: [() => fakeHarness([], { waits: true }), finds()],
    });
    const search = started(await flow.search(ASK));
    await flow.remove(String(search));
    assert.deepEqual([await workspace(listLooks), seen.told], [[], []]);
    const next = started(await flow.search(ASK));
    assert.equal((await look(next)).pages.length, 2);
    assert.deepEqual(seen.failures, []);
  },
);

void test("a wish taken off while the AI's question stands is not looked for, and the pages are its own", async () => {
  const told: string[] = [];
  const { flow, look, workspace } = await flowOn({
    turns: [
      () => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) }),
      finds((task) => Promise.resolve(void told.push(task))),
    ],
  });
  const search = started(await flow.search(ASK));
  await look(search);
  await workspace(setWish(search, WORDS[1] ?? "", false));
  await flow.confirm(String(search));
  const { pages, otherWords } = await look(search);
  assert.deepEqual([pages.length, otherWords], [2, false]);
  assert.doesNotMatch(told.join(), /no agencies/);
});

void test("the words that are searched for are those the search was begun with", async () => {
  const told: string[] = [];
  const on: Awaited<ReturnType<typeof flowOn>> = await flowOn({
    turns: [finds((task) => Promise.resolve(void told.push(task)))],
    // The person takes a wish off right before the AI starts.
    atOnline: () => void on.workspace(setWish(1, WORDS[1] ?? "", false)),
  });
  const search = started(await on.flow.search(ASK));
  assert.equal((await on.look(search)).otherWords, true);
  assert.match(told.join(), /no agencies/);
});

void test("the last wish taken off while the yes is saved searches for nothing, and says so", async () => {
  let saves = false;
  const on: Awaited<ReturnType<typeof flowOn>> = await flowOn({
    turns: [() => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) })],
    atSettings: () => {
      if (saves) for (const word of WORDS) void on.workspace(setWish(1, word, false));
    },
  });
  const search = started(await on.flow.search(ASK));
  await on.look(search);
  saves = true;
  assert.deepEqual(await on.flow.confirm(String(search)), refused("noWords"));
  assert.equal(on.seen.turns, 1);
  assert.notEqual(on.flow.asks(search), null);
});

void test("a search that is removed takes its question along, and leaves that of another", async () => {
  const { flow, look } = await flowOn({
    turns: [() => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) })],
  });
  const other = started(await flow.search(ASK));
  await look(other);
  const search = started(await flow.search({ ...ASK, wishes: ["Oslo"] }));
  await look(search);
  await flow.remove(String(other));
  assert.notEqual(flow.asks(search), null);
  await flow.remove(String(search));
  assert.equal(flow.asks(search), null);
});

void test("the words go to the AI that was checked, though another is picked right after", async () => {
  let settings: Settings = { language: "en", appearance: "system" };
  const picked: unknown[] = [];
  const { flow, look } = await flowOn({
    agent: () => settings,
    atOnline: () => {
      settings = { ...settings, codexModel: "another" };
    },
    turns: [
      (_confirmed, setup) => {
        picked.push(setup.model ?? null);
        return finds()();
      },
    ],
  });
  await look(started(await flow.search(ASK)));
  assert.deepEqual(picked, [null]);
});

void test("a listed page on a site an organisation keeps the agent off is not opened to be read", async (t) => {
  t.after(() => keepOffSites([]));
  const { flow, seen, ask } = await searchedFor();
  keepOffSites([SITE]);
  assert.deepEqual(await flow.here(ask), refused("keptOff"));
  assert.deepEqual([seen.opened, seen.reads, seen.turns], [[], 0, 1]);
});
