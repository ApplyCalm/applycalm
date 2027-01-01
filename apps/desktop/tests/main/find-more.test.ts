// Showing more of a list: the person's hold on the tab, the checks before each press and read, and
// how the reading of a list ends (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import type { MoreResult, MoreScope } from "@applycalm/browser-engine/show-more";
import { followsList, type ListTab, pressesMore, type Pressed } from "../../src/main/find-more.ts";
import type { PageRead } from "../../src/main/find-page.ts";
import { type Watch, watchOf } from "../../src/main/find-watch.ts";
import { move, played } from "./played-tab.ts";

const SITE = "https://jobs.example.com";
const LIST = `${SITE}/list`;
const SECOND = `${LIST}?page=2`;
const TREE = [
  "- main [ref=e1]:",
  '  - link "Map Editor" [ref=e2]',
  '  - button "Show more" [ref=e3]',
  '  - link "Next page" [ref=e4]',
  '  - button "Load more jobs" [ref=e5]',
].join("\n");

/**
 * What pressing the controls of TREE comes to, each answered as `answers` says, by its ref. The
 * link to its next page leads to `next`.
 */
async function pressing(answers: Readonly<Record<string, MoreResult>>, next = SECOND) {
  const tried: string[] = [];
  const opens: (string | undefined)[] = [];
  const came = await pressesMore(
    {
      snapshot: () => Promise.resolve({ read: { address: LIST, title: "Jobs", tree: TREE } }),
      links: () => new Map([["e4", next]]),
    },
    (act) => {
      assert.equal(act.kind, "click");
      const ref = "ref" in act ? act.ref : "";
      tried.push(ref);
      return Promise.resolve(answers[ref] ?? { refused: "only_shows_more" });
    },
    (press) => opens.push(press?.opens),
    { stop: new AbortController().signal, failed: (error) => assert.ifError(error) },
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
  const first = (answer: MoreResult) => pressing({ e4: answer, e5: off, e3: off });
  const all = async (answer: MoreResult) => (await first(answer)).came;
  const handoff = "button_needs_human";
  const left = await first({ handoff });
  assert.deepEqual([left.came, left.tried], ["byHand", ["e4", "e5", "e3"]]);
  // Nothing more is pressed once the page posted something.
  const posted = await first({ handoff, pagePosted: true });
  assert.deepEqual([posted.came, posted.tried], ["byHand", ["e4"]]);
  assert.equal(await all({ refused: "only_shows_more" }), "byHand");
  assert.equal(await all({ failed: "net::ERR_FAILED" }), "byHand");
  assert.equal(await all({ handoff: "site_not_confirmed" }), "away");
  assert.equal(await all({ refused: "persons_tab" }), "taken");
  assert.equal(await all({ refused: "enough_shown" }), "more");
  assert.equal(await all(off), "none");
  // A "Show more" that is none of a list's unfolds a text, and says nothing of the list.
  assert.equal((await pressing({ e4: off, e5: off })).came, "none");
});

void test("a link that signs the person out or leads to messages is never pressed", async () => {
  const off = { refused: "nothing_more" } as const;
  for (const to of [`${SITE}/logout`, `${SITE}/messages`]) {
    const { came, tried } = await pressing({ e5: { acted: true } }, to);
    assert.deepEqual([came, tried], ["acted", ["e5"]]);
    assert.equal((await pressing({ e5: off, e3: off }, to)).came, "byHand");
  }
});

void test("a page whose read fails is not pressed, and its list may go on", async () => {
  const failures: unknown[] = [];
  const { signal: stop } = new AbortController();
  const failed = (error: unknown) => failures.push(error);
  const broken = new Error("Target closed");
  for (const snapshot of [
    () => Promise.reject(broken),
    () => Promise.resolve({ refused: "page_changed" } as const),
  ])
    assert.equal(
      await pressesMore({ snapshot, links: () => new Map() }, never, () => undefined, {
        stop,
        failed,
      }),
      "more",
    );
  assert.deepEqual(failures, [broken]);
});

const never = () => Promise.reject(new Error("Nothing is read there"));

const pageWith = (jobs: number, address = LIST, says = ""): PageRead => {
  const at = Array.from({ length: jobs }, (_none, index) => index + 1);
  const tree = [
    "- main [ref=e1]:",
    ...at.map((job) => `  - link "Map Editor ${job}" [ref=j${job}]`),
    ...(says === "" ? [] : [`  - text: ${says}`]),
  ];
  const links = new Map(at.map((job) => [`j${job}`, `${SITE}/job/${job}`]));
  return { address, title: "Jobs", page: listedPage({ address, tree: tree.join("\n") }, links) };
};

interface Given {
  readonly press?: (
    scope: MoreScope,
    expects: Watch["expects"],
    shows: (page: PageRead) => void,
  ) => Pressed;
  /** Whether the page shows a control for more, or why nobody knows. */
  readonly hasMore?: boolean | "unread";
  readonly agreed?: () => boolean;
  /** The address the list has at first. */
  readonly from?: string;
  /** Whether the tab was opened for the list just now, with no page in it yet. */
  readonly opened?: boolean;
  /** Whether the page that shows asks for a password, though it may not be read. */
  readonly asksSignIn?: boolean;
  /** For how long the test waits for a page that never comes. A read that shows one ends sooner. */
  readonly most?: number;
}

/** Long enough for any computer, as no test waits for its end. */
const LONG_MS = 20_000;
/** For a test that sees what is said once the time is up. */
const SHORT_MS = 30;

/** A list on a tab that shows what the test says. */
function follows(given: Given = {}) {
  const tab = played();
  const stop = new AbortController();
  const at = {
    page: pageWith(2, given.from),
    isEmpty: given.opened === true,
    reads: 0,
    presses: 0,
    readsUntil: undefined as { count: number; page: PageRead } | undefined,
  };
  const address = () => (at.isEmpty ? "" : "address" in at.page ? at.page.address : LIST);
  const list: ListTab = {
    address,
    tells: tab.tells,
    asksSignIn: () => Promise.resolve(given.asksSignIn === true),
    read: () => {
      at.reads += 1;
      at.isEmpty = false;
      if (at.readsUntil !== undefined && at.reads > at.readsUntil.count)
        at.page = at.readsUntil.page;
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
    hasMore: () => Promise.resolve(given.hasMore === "unread" ? undefined : given.hasMore === true),
  };
  const { from = LIST, opened = false, most = LONG_MS } = given;
  const watch = watchOf(tab.tells, from);
  const pace = { wait: 1, most };
  const ahead = followsList(list, { address: from, watch, opened, pace });
  const next = (had: ReadonlySet<string> = new Set()) =>
    ahead.next({ had, most: 7, stop: stop.signal });
  const after = () => ahead.after({ had: new Set(), stop: stop.signal });
  return { ...tab, stop, page: at, ahead, next, after };
}
const said = (next: object) => ("ends" in next ? next.ends : "address" in next && next.address);

void test("what a press shows is read once it stays the same, on this page or the next", async () => {
  for (const shown of [pageWith(4), pageWith(4, SECOND)]) {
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
  // A next page with the same jobs is given too, once it had its time to show others.
  const same = pageWith(2, SECOND);
  const press: Given["press"] = (_scope, _expects, shows) => {
    shows(same);
    return "acted";
  };
  assert.equal(await follows({ press, most: SHORT_MS }).next(), same);
});

void test("a page that says it loads is waited for until it shows a job it had not", async () => {
  const more = pageWith(4);
  const list = follows({
    press: (_scope, _expects, shows) => {
      shows(pageWith(2, LIST, "Loading more jobs"));
      // Two reads of the same words are no sign that the jobs came.
      list.page.readsUntil = { count: list.page.reads + 4, page: more };
      return "acted";
    },
  });
  assert.equal(await list.next(), more);
  const stuck = follows({
    hasMore: true,
    most: SHORT_MS,
    press: (_scope, _expects, shows) => {
      shows(pageWith(2, LIST, "Loading more jobs"));
      return "acted";
    },
  });
  assert.equal(said(await stuck.next()), "byHand");
});

void test("a list with no way on ends, and one that needs the person's press says so", async () => {
  assert.equal(said(await follows({ press: () => "none" }).next()), "end");
  assert.equal(said(await follows({ press: () => "byHand" }).next()), "byHand");
  // The press changed nothing. A control that went or was switched off at it is no end of the list.
  const pressed = async (hasMore: NonNullable<Given["hasMore"]>) =>
    said(await follows({ press: () => "acted", hasMore, most: SHORT_MS }).next());
  assert.equal(await pressed(true), "byHand");
  assert.equal(await pressed(false), "more");
  assert.equal(await pressed("unread"), "more");
  assert.equal(await follows({ hasMore: true }).after(), "more");
  assert.equal(await follows().after(), "end");
  // Nobody knows what stands on a page that could not be read.
  assert.equal(await follows({ hasMore: "unread" }).after(), "more");
});

/** The next page with nothing but `links` and the word that it loads. */
const drawing = (links: ReadonlyMap<string, string>): PageRead => {
  const tree = [
    "- main [ref=e1]:",
    ...[...links.keys()].map((ref) => `  - link "${ref}" [ref=${ref}]`),
  ];
  const page = listedPage(
    { address: SECOND, tree: [...tree, "  - text: Loading"].join("\n") },
    links,
  );
  return { address: SECOND, title: "Jobs", page };
};
const opens =
  (page: PageRead): NonNullable<Given["press"]> =>
  (_scope, _expects, shows) => {
    shows(page);
    return "acted";
  };

void test("a next page that shows no job yet is waited for, and is no end of the list", async () => {
  const had = new Set([`${SITE}/job/1`, `${SITE}/job/2`]);
  // An ordinary link of the page is no sign of its jobs.
  const about = drawing(new Map([["about", `${SITE}/about`]]));
  const slow = follows({ press: opens(about) });
  slow.page.readsUntil = { count: 6, page: pageWith(4, SECOND) };
  assert.equal(said(await slow.next(had)), SECOND);
  assert.ok(slow.page.reads > 6);
  // With no link at all when the time is up, there is nothing for a turn to read.
  const blank = follows({ press: opens(drawing(new Map())), most: SHORT_MS });
  assert.equal(said(await blank.next(had)), "empty");
});

void test("a list that goes from http to https is the same site, and the other way is not", async () => {
  const plain = "http://jobs.example.com/list";
  for (const [from, to, ends] of [
    [plain, `${SITE}/list?page=2`, `${SITE}/list?page=2`],
    [LIST, `${plain}?page=2`, "away"],
  ] as const) {
    const press: Given["press"] = (_scope, _expects, shows) => {
      shows(pageWith(4, to));
      return "acted";
    };
    // The page that is away is looked at once more, as it may ask for a password.
    const most = ends === "away" ? SHORT_MS : LONG_MS;
    assert.equal(said(await follows({ press, from, most }).next()), ends);
  }
});

void test("a page that fails a check of the first read is not pressed", async () => {
  for (const [page, ends] of [
    [pageWith(2, `${SITE}/messages/7`), "away"],
    [pageWith(2, "https://elsewhere.example.com/list"), "away"],
    [{ refused: "signIn" }, "signIn"],
    // One read that came to nothing says nothing of the list.
    [{ refused: "unreadable" }, "more"],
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
    assert.equal(said(await follows({ press, most: SHORT_MS }).next()), ends);
  }
});

void test("a next page that the site sends to its sign-in says so, on any address", async () => {
  for (const to of [`${SITE}/login?next=2`, "https://id.example.org/start"])
    for (const press of [
      opens(pageWith(0, to)),
      // The guard tells of a press that left the site.
      (_scope: MoreScope, _expects: Watch["expects"], shows: (page: PageRead) => void) => {
        shows(pageWith(0, to));
        return "away" as const;
      },
    ]) {
      assert.equal(said(await follows({ press, asksSignIn: true }).next()), "signIn");
      assert.equal(said(await follows({ press, most: SHORT_MS }).next()), "away");
    }
});

const HAD = new Set([`${SITE}/job/1`, `${SITE}/job/2`]);

void test("a list opened in a tab of its own is read on once that shows it again", async () => {
  const press = opens(pageWith(4, SECOND));
  const list = follows({
    opened: true,
    press: (...given) => {
      list.page.readsUntil = undefined;
      return press(...given);
    },
  });
  // Its own load, and the step a site puts before its page.
  list.goes(move(LIST, { byPage: false }));
  list.goes(move(LIST));
  list.page.page = { refused: "unreadable" };
  list.page.readsUntil = { count: 3, page: pageWith(2) };
  assert.equal(said(await list.next(HAD)), SECOND);
  // The site may send it on to an address of its own.
  const sent = follows({ opened: true, press });
  sent.page.page = pageWith(2, `${LIST}?lang=en`);
  assert.equal(said(await sent.next(HAD)), SECOND);
});

void test("a tab opened for a list that shows another page is not pressed", async () => {
  for (const [page, ends] of [
    [pageWith(0, `${SITE}/start`), "away"],
    [pageWith(2, "https://elsewhere.example.com/list"), "away"],
    [pageWith(0), "more"],
    [{ refused: "unreadable" }, "more"],
    [{ refused: "signIn" }, "signIn"],
  ] as const) {
    const list = follows({ opened: true, most: SHORT_MS });
    list.page.page = page;
    assert.equal(said(await list.next(HAD)), ends);
    assert.equal(list.page.presses, 0);
  }
  const typed = follows({ opened: true });
  typed.goes(move(`${SITE}/job/7`, { byPage: false }));
  assert.equal(said(await typed.next(HAD)), "away");
  assert.equal(typed.page.reads, 0);
});

void test("a press while the list was read for the first time ends the reading after it", async () => {
  const tab = played();
  const watch = watchOf(tab.tells, LIST);
  tab.presses();
  const list = { tells: tab.tells, read: never, agreed: never, press: never, hasMore: never };
  const ahead = followsList(
    { ...list, asksSignIn: never, address: () => LIST },
    { address: LIST, watch, opened: false },
  );
  const told: string[] = [];
  ahead.onLeft((why) => told.push(why));
  const { signal: stop } = new AbortController();
  assert.equal(said(await ahead.next({ had: HAD, most: 1, stop })), "taken");
  assert.deepEqual(told, ["taken"]);
});

void test("the person's press ends the reading at once, before a press or after it", async () => {
  const before = follows();
  before.presses();
  assert.equal(said(await before.next()), "taken");
  assert.deepEqual([before.page.reads, before.page.presses], [0, 0]);
  // What fails in the press ends the reading as the person's own press does, so it is looked at after.
  const seen = { aborted: false, drives: true };
  const during = follows({
    press: ({ mayDrive, taken }, _expects, shows) => {
      during.presses();
      seen.aborted = taken?.aborted === true;
      try {
        mayDrive?.();
      } catch {
        seen.drives = false;
      }
      shows(pageWith(4));
      return "acted";
    },
  });
  assert.equal(said(await during.next()), "taken");
  assert.deepEqual(seen, { aborted: true, drives: false });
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
  const watch = watchOf(other.tells, LIST);
  const ahead = followsList(
    { ...list, asksSignIn: never, address: () => `${SITE}/job/7` },
    { address: LIST, watch, opened: false },
  );
  const { signal: stop } = new AbortController();
  assert.equal(said(await ahead.next({ had: new Set(), most: 1, stop })), "away");
  ahead.end();
  assert.equal(other.heard(), 0);
});
