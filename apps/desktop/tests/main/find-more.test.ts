// Showing more of a list: the person's hold on the tab, the checks before each press and read, and
// how the reading of a list ends (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import type { MoreResult, MoreScope } from "@applycalm/browser-engine/show-more";
import type { Move } from "../../src/main/find-hold.ts";
import {
  followsList,
  type ListTab,
  pressesMore,
  type Pressed,
  type Watch,
  watchOf,
} from "../../src/main/find-more.ts";
import type { PageRead } from "../../src/main/find-page.ts";

const SITE = "https://jobs.example.com";
const LIST = `${SITE}/list`;
const SECOND = `${LIST}?page=2`;
const move = (url: string, more: Partial<Move> = {}): Move => ({
  url,
  sameDocument: false,
  byPage: true,
  ...more,
});

/** A tab whose moves and presses the test plays. */
function played() {
  const at = { gone: false };
  const [moves, heardPress] = [new Set<(move: Move) => void>(), new Set<() => void>()];
  const closed = new Set<() => void>();
  return {
    at,
    tells: {
      moves: (heard: (move: Move) => void) => {
        moves.add(heard);
        return () => moves.delete(heard);
      },
      presses: (heard: () => void) => {
        heardPress.add(heard);
        return () => heardPress.delete(heard);
      },
      closes: (heard: () => void) => {
        closed.add(heard);
        return () => closed.delete(heard);
      },
      gone: () => at.gone,
    },
    closes: () => {
      at.gone = true;
      closed.forEach((heard) => heard());
    },
    goes: (to: Move) => moves.forEach((heard) => heard(to)),
    presses: () => heardPress.forEach((heard) => heard()),
    heard: () => moves.size + heardPress.size + closed.size,
  };
}

void test("a press or a move of the person's takes the tab, and a move of the app's press does not", () => {
  const own = (opens: string | undefined, to: Move) => {
    const { tells, goes } = played();
    const watch = watchOf(tells);
    watch.expects({ opens });
    goes(to);
    return watch.why();
  };
  const typed = { byPage: false };
  assert.equal(own(SECOND, move(SECOND, typed)), undefined);
  assert.equal(own(undefined, move(SECOND)), undefined, "the page's script went there");
  assert.equal(own(SECOND, move(`${SITE}/job/7`, typed)), "away", "an address the person typed");
  const { tells, goes, presses, at, heard } = played();
  const watch = watchOf(tells);
  const told: string[] = [];
  watch.onLeft((why) => told.push(why));
  // A site may note what it shows in the address of a page that stays.
  goes(move(SECOND, { sameDocument: true }));
  assert.deepEqual([watch.why(), watch.signal.aborted], [undefined, false]);
  presses();
  goes(move(`${SITE}/job/7`));
  assert.deepEqual([watch.why(), watch.signal.aborted], ["taken", true]);
  watch.end();
  assert.equal(heard(), 0);
  // The person is told at once, and of the first cause alone.
  assert.deepEqual(told, ["taken"]);
  const shut = played();
  const other = watchOf(shut.tells);
  other.onLeft((why) => told.push(why));
  shut.closes();
  assert.deepEqual([other.why(), told.at(-1)], ["away", "away"]);
  other.end();
  at.gone = true;
  assert.equal(watchOf(tells).why(), "away");
});

const TREE = [
  "- main [ref=e1]:",
  '  - link "Map Editor" [ref=e2]',
  '  - button "Show more" [ref=e3]',
  '  - link "Next page" [ref=e4]',
  '  - button "Load more jobs" [ref=e5]',
].join("\n");

/** What pressing the controls of TREE comes to, each answered as `answers` says, by its ref. */
async function pressing(answers: Readonly<Record<string, MoreResult>>) {
  const tried: string[] = [];
  const opens: (string | undefined)[] = [];
  const came = await pressesMore(
    {
      snapshot: () => Promise.resolve({ read: { address: LIST, title: "Jobs", tree: TREE } }),
      links: () => new Map([["e4", SECOND]]),
    },
    (act) => {
      assert.equal(act.kind, "click");
      const ref = "ref" in act ? act.ref : "";
      tried.push(ref);
      return Promise.resolve(answers[ref] ?? { refused: "only_shows_more" });
    },
    (press) => opens.push(press?.opens),
  );
  return { came, tried, opens };
}

void test("the first control the guard lets through is pressed, and no other after it", async () => {
  assert.deepEqual(await pressing({ e4: { refused: "nothing_more" }, e5: { acted: true } }), {
    came: "acted",
    tried: ["e4", "e5"],
    opens: [SECOND, undefined],
  });
});

void test("a control the guard keeps from being pressed is left to the person", async () => {
  const off = { refused: "nothing_more" } as const;
  const all = async (answer: MoreResult) => (await pressing({ e4: answer, e5: off, e3: off })).came;
  assert.equal(await all({ handoff: "button_needs_human" }), "byHand");
  assert.equal(await all({ handoff: "button_needs_human", pagePosted: true }), "byHand");
  assert.equal(await all({ refused: "only_shows_more" }), "byHand");
  assert.equal(await all({ failed: "net::ERR_FAILED" }), "byHand");
  assert.equal(await all({ handoff: "site_not_confirmed" }), "away");
  assert.equal(await all({ refused: "persons_tab" }), "taken");
  assert.equal(await all({ refused: "enough_shown" }), "more");
  assert.equal(await all(off), "none");
  // A "Show more" that is none of a list's unfolds a text, and says nothing of the list.
  assert.equal((await pressing({ e4: off, e5: off })).came, "none");
});

const pageWith = (jobs: number, address = LIST): PageRead => {
  const at = Array.from({ length: jobs }, (_none, index) => index + 1);
  const tree = [
    "- main [ref=e1]:",
    ...at.map((job) => `  - link "Map Editor ${job}" [ref=j${job}]`),
  ];
  const links = new Map(at.map((job) => [`j${job}`, `${SITE}/job/${job}`]));
  return { address, title: "Jobs", page: listedPage({ address, tree: tree.join("\n") }, links) };
};

const never = () => Promise.reject(new Error("Nothing is read there"));

interface Given {
  readonly press?: (
    scope: MoreScope,
    expects: Watch["expects"],
    shows: (page: PageRead) => void,
  ) => Pressed;
  readonly hasMore?: boolean;
  readonly agreed?: () => boolean;
}

/** A list on a tab that shows what the test says. */
function follows(given: Given = {}) {
  const tab = played();
  const stop = new AbortController();
  const at = { page: pageWith(2), reads: 0, presses: 0 };
  const address = () => ("address" in at.page ? at.page.address : LIST);
  const list: ListTab = {
    address,
    tells: tab.tells,
    read: () => {
      at.reads += 1;
      return Promise.resolve(at.page);
    },
    agreed: (site) => {
      assert.equal(site, "jobs.example.com");
      return Promise.resolve(given.agreed?.() ?? true);
    },
    press: (scope, expects) => {
      at.presses += 1;
      const shows = (page: PageRead) => {
        at.page = page;
      };
      return Promise.resolve(given.press?.(scope, expects, shows) ?? "none");
    },
    hasMore: () => Promise.resolve(given.hasMore === true),
  };
  const pace = { wait: 1, most: 30 };
  const ahead = followsList(list, { address: LIST, stop: stop.signal, pace });
  return { ...tab, stop, page: at, ahead, next: () => ahead.next({ had: new Set(), most: 7 }) };
}
const said = (next: object) => ("ends" in next ? next.ends : "address" in next && next.address);

void test("what a press shows is read once it stays the same, on this page or the next", async () => {
  for (const shown of [pageWith(4), pageWith(2, SECOND)]) {
    const { next, page } = follows({
      press: ({ sites, most }, _expects, shows) => {
        assert.deepEqual([sites, most], [[LIST], 7]);
        shows(shown);
        return "acted";
      },
    });
    assert.equal(await next(), shown);
    assert.equal(page.reads, 3);
  }
});

void test("a list with no way on ends, and one that needs the person's press says so", async () => {
  assert.equal(said(await follows({ press: () => "none" }).next()), "end");
  assert.equal(said(await follows({ press: () => "byHand" }).next()), "byHand");
  // The press changed nothing: its control stands there still, or it went.
  assert.equal(said(await follows({ press: () => "acted", hasMore: true }).next()), "byHand");
  assert.equal(said(await follows({ press: () => "acted" }).next()), "end");
  assert.equal(await follows({ hasMore: true }).ahead.after(), "more");
  assert.equal(await follows().ahead.after(), "end");
});

void test("a page that fails a check of the first read is not pressed", async () => {
  for (const [page, ends] of [
    [pageWith(2, `${SITE}/messages/7`), "away"],
    [pageWith(2, "https://elsewhere.example.com/list"), "away"],
    [{ refused: "signIn" }, "signIn"],
    [{ refused: "unreadable" }, "away"],
  ] as const) {
    const list = follows();
    list.page.page = page;
    assert.equal(said(await list.next()), ends);
    assert.equal(list.page.presses, 0);
  }
  // They took their yes back in Settings, and the press to read on asks for it again.
  const off = follows({ agreed: () => false });
  assert.equal(said(await off.next()), "more");
  assert.deepEqual([off.page.reads, off.page.presses], [0, 0]);
});

void test("a press that leads to a sign-in, to messages or off the site gives nothing", async () => {
  for (const [page, ends] of [
    [pageWith(2, `${SITE}/messages/7`), "away"],
    [pageWith(2, "https://elsewhere.example.com/list"), "away"],
    [{ refused: "signIn" }, "signIn"],
  ] as const) {
    const press: Given["press"] = (_scope, _expects, shows) => {
      shows(page);
      return "acted";
    };
    assert.equal(said(await follows({ press }).next()), ends);
  }
});

void test("the person's press ends the reading at once, before a press or after it", async () => {
  const before = follows();
  before.presses();
  assert.equal(said(await before.next()), "taken");
  assert.deepEqual([before.page.reads, before.page.presses], [0, 0]);
  const during = follows({
    press: ({ mayDrive, taken }, _expects, shows) => {
      during.presses();
      assert.equal(taken?.aborted, true);
      assert.throws(() => mayDrive?.());
      shows(pageWith(4));
      return "acted";
    },
  });
  assert.equal(said(await during.next()), "taken");
  const closed = follows();
  closed.at.gone = true;
  assert.equal(said(await closed.next()), "away");
});

void test("a stop ends it, and a page that is not the list's is not followed", async () => {
  const stopped = follows({
    press: () => {
      stopped.stop.abort();
      throw new Error("The turn has ended.");
    },
  });
  assert.equal(said(await stopped.next()), "more");
  const other = played();
  const list = { tells: other.tells, read: never, agreed: never, press: never, hasMore: never };
  const ahead = followsList(
    { ...list, address: () => `${SITE}/job/7` },
    { address: LIST, stop: new AbortController().signal },
  );
  assert.equal(said(await ahead.next({ had: new Set(), most: 1 })), "away");
  ahead.end();
  assert.equal(other.heard(), 0);
});
