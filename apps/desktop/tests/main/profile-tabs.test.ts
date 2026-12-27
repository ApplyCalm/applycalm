// What a change of an application's browser profile closes and opens again (ARCHITECTURE §4.1). The
// person is asked by the answer tested here, so every page that closes must count in it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ProfileKept } from "../../src/shared/profile-calls.ts";
import { movesTabs, type TabSet } from "../../src/main/profile-tabs.ts";

const A = 71;
const B = 72;
const PAGE = "https://maple.example/apply";
const POPUP = "https://maple.example/terms";
const RESULT = "https://board.example/jobs/5";
const ANSWER = "https://maple.example/results?name=Rana";

interface Tab {
  readonly id: number;
  readonly address: string;
}
// The owners are the process's own, and another test file there can leave some on these tabs.
const forgetTabs = () => {
  for (const id of [1, 2, 3, 4, 5, 6]) tabOwners.forget(id);
};
beforeEach(forgetTabs);
afterEach(forgetTabs);

/** A browser whose sets hold `tabs`, by the application each set shows, with what it was told. */
function browserWith(sets: readonly { of?: number; tabs: readonly Tab[]; shown?: number }[]) {
  const did: string[] = [];
  const made = new Map<
    TabSet,
    { tabs: (Tab & { title: string; visit: number })[]; shown: number }
  >();
  const owned = new Map<number | undefined, TabSet>();
  const asked: { loading?: string; sends: boolean } = { sends: false };
  const setOf = (id: number): TabSet => ({
    page: { id },
    open: async ({ href }) =>
      void did.push(`open ${href}${tabOwners.askedOn(id) ? " for its card" : ""}`),
    openSource: async ({ href }, application, card) =>
      did.push(["result", href, application, ...(card ? [card] : [])].join(" ")) > 0,
    close: (child) => void did.push(`close ${child}`),
  });
  for (const { of, tabs, shown = 0 } of sets) {
    const set = setOf(tabs[0]?.id ?? 0);
    made.set(set, { tabs: tabs.map((tab) => ({ ...tab, title: "", visit: 1 })), shown });
    owned.set(of, set);
  }
  const fresh = setOf(999);
  const moves = movesTabs({
    tabs: {
      all: () => [...made.keys()],
      onShow: (application) => owned.get(application),
      persons: () => fresh,
      leave: () => undefined,
    },
    states: made,
    now: () => undefined,
    open: () => undefined,
    follow: () => undefined,
    byPerson: async (move) => move(),
    loading: () => asked.loading,
    empty: async ({ page }) => void did.push(`empty ${page.id}`),
    again: (_id, address) => (address === ANSWER ? PAGE : address === POPUP ? undefined : address),
    sending: () => asked.sends,
  });
  const change = async () => {
    did.push("given");
    return async () => void did.push("taken back");
  };
  const goes = async (application?: number, kept: ProfileKept | null = null) => {
    const reopen = await moves.move(application, change, () => kept);
    if (typeof reopen !== "string") await reopen();
    return { did, reopen };
  };
  return { ...moves, did, goes, asked, made };
}

void test("a popup beside the page of another application counts, though its own page waits", async () => {
  tabOwners.bindPrimary(1, A);
  tabOwners.inheritChild(1, 2);
  tabOwners.bindPrimary(1, B);
  const { closes, goes } = browserWith([
    {
      of: B,
      tabs: [
        { id: 1, address: PAGE },
        { id: 2, address: POPUP },
      ],
    },
  ]);
  assert.deepEqual(closes(A), { pages: 1, others: true, opens: "none" });
  assert.deepEqual((await goes(A)).did, ["given", "close 2"]);
});

void test("the popup of an application that left work stays as another one moves", async () => {
  tabOwners.bindPrimary(1, A);
  tabOwners.inheritChild(1, 2);
  tabOwners.inheritChild(1, 3);
  tabOwners.leaveOwner(A);
  tabOwners.bindPrimary(1, B);
  tabOwners.inheritChild(1, 4);
  const tabs = [1, 2, 3, 4].map((id) => ({ id, address: `${PAGE}/${id}` }));
  const { closes, goes } = browserWith([{ of: B, tabs }]);
  assert.deepEqual(closes(B), { pages: 2, others: true, opens: "again" });
  assert.equal(closes(A).pages, 2, "they are its own still");
  assert.deepEqual((await goes(B)).did, ["given", "close 4", "empty 1", `open ${PAGE}/1`]);
});

void test("a first tab with no page counts for none, and what stands beside it still closes", async () => {
  tabOwners.bindPrimary(1, A);
  tabOwners.bindSource(2, A);
  const waits = {
    of: A,
    tabs: [
      { id: 1, address: "" },
      { id: 2, address: RESULT },
    ],
  };
  assert.deepEqual(browserWith([waits]).closes(A), { pages: 1, others: true, opens: "none" });
  const { closes, goes } = browserWith([{ ...waits, shown: 1 }]);
  assert.deepEqual(closes(A), { pages: 1, others: false, opens: "again" });
  assert.deepEqual((await goes(A)).did, ["given", "close 2", "empty 1", `result ${RESULT} ${A}`]);
  const empty = browserWith([{ tabs: [{ id: 5, address: "" }] }]);
  assert.deepEqual(empty.closes(undefined), { pages: 0, others: false, opens: "none" });
});

void test("a page opened from the site card stays the one its form counts for", async () => {
  const asked = { application: A, address: PAGE };
  const tabs = [
    { id: 1, address: PAGE },
    { id: 2, address: `${PAGE}/step-2` },
  ];
  tabOwners.bindPrimary(1, A);
  tabOwners.bindSource(2, A);
  tabOwners.markAsked(2, asked);
  const beside = browserWith([{ of: A, tabs, shown: 1 }]);
  assert.equal((await beside.goes(A)).did.at(-1), `result ${PAGE}/step-2 ${A} ${PAGE}`);
  tabOwners.markAsked(1, asked);
  try {
    const first = await browserWith([{ of: A, tabs }]).goes(A);
    assert.equal(first.did.at(-1), `open ${PAGE} for its card`, "known before the page loads");
    assert.deepEqual(tabOwners.askedOn(999), asked);
  } finally {
    tabOwners.forget(999);
  }
});

void test("a first page that still loads counts, and opens again where its address is known", async () => {
  const { closes, asked, goes } = browserWith([{ tabs: [{ id: 5, address: "" }] }]);
  asked.loading = "";
  assert.deepEqual(closes(undefined), { pages: 1, others: false, opens: "none" });
  asked.loading = PAGE;
  assert.deepEqual(closes(undefined), { pages: 1, others: false, opens: "again" });
  assert.deepEqual((await goes()).did, ["given", "empty 5", `open ${PAGE}`]);
});

void test("the answer to a form opens as the page before it, or not at all", async () => {
  const first = browserWith([{ tabs: [{ id: 5, address: ANSWER }] }]);
  assert.deepEqual(first.closes(undefined), { pages: 1, others: false, opens: "before" });
  assert.deepEqual((await first.goes()).did, ["given", "empty 5", `open ${PAGE}`]);
  const beside = browserWith([
    {
      tabs: [
        { id: 5, address: PAGE },
        { id: 6, address: POPUP },
      ],
      shown: 1,
    },
  ]);
  assert.deepEqual(beside.closes(undefined), { pages: 2, others: true, opens: "answer" });
  assert.deepEqual((await beside.goes()).did, ["given", "close 6", "empty 5"]);
});

void test("what keeps the tabs once the profile is written takes the change back and closes none", async () => {
  const { goes } = browserWith([{ tabs: [{ id: 5, address: PAGE }] }]);
  assert.deepEqual(await goes(undefined, "sending"), {
    did: ["given", "taken back"],
    reopen: "sending",
  });
});

void test("a tab opened while the profile is written is asked about its form, and closes too", async () => {
  const { move, made, did, asked } = browserWith([{ tabs: [{ id: 5, address: PAGE }] }]);
  const [state] = made.values();
  const change = async () => {
    state?.tabs.push({ id: 6, address: "", title: "", visit: 0 });
    asked.sends = true;
    return () => Promise.resolve();
  };
  const moved = await move(undefined, change, (sending) => {
    assert.equal(sending(), true);
    return null;
  });
  assert.equal(typeof moved, "function");
  assert.deepEqual(did, ["close 6", "empty 5"]);
});

void test("an empty tab the person opened closes with the rest, and counts for no page", async () => {
  tabOwners.bindPrimary(1, A);
  tabOwners.inheritChild(1, 2);
  tabOwners.markOwn(2);
  const tabs = [
    { id: 1, address: PAGE },
    { id: 2, address: "" },
  ];
  const { closes, goes } = browserWith([{ of: A, tabs }]);
  assert.deepEqual(closes(A), { pages: 1, others: false, opens: "again" });
  assert.deepEqual((await goes(A)).did, ["given", "close 2", "empty 1", `open ${PAGE}`]);
});
