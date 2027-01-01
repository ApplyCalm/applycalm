// Opening a page a web search listed and reading it once it has drawn its jobs (ARCHITECTURE §6.6).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { opensPage, readDrawn, standsAt } from "../../src/main/find-open.ts";
import type { PageRead } from "../../src/main/find-page.ts";

const LIST = "https://jobs.example.com/list";
const onWeb = () => Promise.resolve(["93.184.216.34"]);
const noAnswer = () => new Promise<string[]>(() => {});
const atHome = () => Promise.resolve(["192.168.1.1"]);

interface Tab {
  readonly loading: boolean;
  /** Where the site led to by then. */
  readonly address?: string;
  readonly failed?: string;
  /** Whether the person went elsewhere by then. */
  readonly away?: true;
}

function browser(states: readonly Tab[]) {
  const did: string[] = [];
  let at = 0;
  let now: Tab | undefined;
  return {
    did,
    open: (address: string) => {
      did.push(address);
      return Promise.resolve(true);
    },
    shown: () => {
      now = states[Math.min(at++, states.length - 1)];
      return now && { address: LIST, ...now };
    },
    holds: () => ({
      stands: () => now?.away !== true,
      end: () => did.push("let go"),
      loaded: () => did.push("loaded"),
    }),
    reload: () => {
      did.push("reload");
    },
  };
}

/** How the opening of LIST in `tab` ended, and what it did there. */
async function opened(
  { did, ...tab }: ReturnType<typeof browser>,
  how: Parameters<typeof opensPage>[2] = {},
) {
  const end = await opensPage({ ...tab, resolve: onWeb }, LIST, how);
  return { end: typeof end === "string" ? end : "opened", did };
}

void test("a page opens once its load has ended and stays held, and one that fails is let go", async () => {
  const tab = browser([{ loading: true }, { loading: true }, { loading: false }]);
  assert.deepEqual(await opened(tab), { end: "opened", did: [LIST, "loaded"] });
  const lost = browser([{ loading: true }, { loading: false, failed: "ERR_TIMED_OUT" }]);
  assert.deepEqual(await opened(lost), { end: "notOpened", did: [LIST, "loaded", "let go"] });
});

void test("a page that never ends loading is read as it is", async () => {
  assert.equal((await opened(browser([{ loading: true }]), { most: 150 })).end, "opened");
});

void test("Stop ends the opening of a page that never ends loading", async () => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 20);
  const end = await opened(browser([{ loading: true }]), { stop: stop.signal });
  assert.deepEqual(end, { end: "cancelled", did: [LIST, "loaded", "let go"] });
});

void test("Stop ends the lookup of a host that never answers, and nothing opens", async () => {
  const tab = browser([{ loading: false }]);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 20);
  assert.equal(
    await opensPage({ ...tab, resolve: noAnswer }, LIST, { stop: stop.signal }),
    "cancelled",
  );
  assert.deepEqual(tab.did, []);
});

void test("a page whose last try failed is loaded again", async () => {
  const tab = browser([{ loading: false, failed: "ERR_TIMED_OUT" }, { loading: false }]);
  assert.deepEqual(await opened(tab), { end: "opened", did: [LIST, "reload", "loaded"] });
});

void test("a page the person left while it loaded is not the one that opened", async () => {
  const left = browser([{ loading: true }, { loading: true }, { loading: false, away: true }]);
  assert.equal((await opened(left)).end, "away");
  const other = { ...browser([{ loading: false }]), resolve: onWeb, holds: () => undefined };
  assert.equal(await opensPage(other, LIST), "away");
});

void test("nothing opens off the public web, nor with as many tabs as the browser takes", async () => {
  const tab = browser([{ loading: false }]);
  assert.equal(await opensPage({ ...tab, resolve: atHome }, LIST), "notOpened");
  assert.equal(await opensPage({ ...tab, resolve: onWeb }, "http://127.0.0.1/list"), "notOpened");
  assert.deepEqual(tab.did, []);
  const full = { ...tab, open: () => Promise.resolve(false) };
  assert.equal(await opensPage({ ...full, resolve: onWeb }, LIST), "noTab");
});

/** A browser whose page the site sends on to `address`. */
const led = (address: string) => browser([{ loading: true }, { loading: false, address }]);
const resolve = (host: string) => (host === "intranet.example.com" ? atHome() : onWeb());

void test("a page led to a host that is not on the public web is let go", async () => {
  const home = led("https://intranet.example.com/list");
  assert.equal(await opensPage({ ...home, resolve }, LIST), "notOpened");
  assert.deepEqual(home.did, [LIST, "loaded", "let go"]);
  const other = led("https://careers.example.org/list");
  assert.equal(typeof (await opensPage({ ...other, resolve }, LIST)), "object");
});

void test("a page that moves on while the host it led to is looked up is not the one that opened", async () => {
  const tab = led("https://careers.example.org/list");
  let stays = true;
  const opener = {
    ...tab,
    // The hold ends at any move once the load has ended, and not before.
    holds: () => ({ ...tab.holds(), stands: () => stays }),
    resolve: (host: string) => {
      if (host === "careers.example.org") {
        assert.ok(tab.did.includes("loaded"));
        stays = false;
      }
      return onWeb();
    },
  };
  assert.equal(await opensPage(opener, LIST), "away");
});

void test("a page whose site changed its address is shown in its tab, while it stands there", () => {
  let [at, stands] = [LIST, true];
  const places = standsAt(() => at);
  const hold = places.follow(LIST, { stands: () => stands, end: () => (stands = false) });
  at = `${LIST}?view=all`;
  hold.end();
  const open = (address: string) => address === `${LIST}?view=all`;
  assert.equal(places.last(LIST, open), `${LIST}?view=all`);
  assert.equal(
    places.last(LIST, () => false),
    LIST,
    "its tab was closed or shows another page",
  );
  // One the person went away from is no place of this page.
  [at, stands] = ["https://jobs.example.com/job/7", false];
  hold.end();
  assert.equal(
    places.last(LIST, () => true),
    `${LIST}?view=all`,
  );
});

const LINKS = new Map([["e3", "https://jobs.example.com/1"]]);
const reads = (tree: readonly string[]): PageRead => ({
  address: LIST,
  title: "Jobs",
  page: listedPage({ address: LIST, tree: tree.join("\n") }, LINKS),
});
const EMPTY = reads(["- main [ref=e1]: Loading"]);
const DRAWN = reads(["- main [ref=e1]:", '  - link "Map Editor" [ref=e3]']);
const PACE = { stop: new AbortController().signal, wait: 1, most: 5000 };
const HELD = { stands: () => true };

function answers(all: readonly PageRead[]) {
  let at = 0;
  const read = () => Promise.resolve(all[Math.min(at++, all.length - 1)] ?? EMPTY);
  return { read, times: () => at };
}

void test("a list a script draws is read once it stays the same", async () => {
  const page = answers([EMPTY, { refused: "unreadable" }, EMPTY, DRAWN, DRAWN]);
  assert.equal(await readDrawn(page.read, HELD, PACE), DRAWN);
  assert.equal(page.times(), 5);
});

void test("a page that asks for a password is read once, and one with no list to the end", async (t) => {
  const signIn = answers([{ refused: "signIn" }]);
  assert.deepEqual(await readDrawn(signIn.read, HELD, PACE), { refused: "signIn" });
  assert.equal(signIn.times(), 1);
  // Each read takes 20 ms of a clock that the test moves, so the third ends the time there is.
  t.mock.timers.enable({ apis: ["Date"] });
  const empty = answers([EMPTY]);
  const read = () => {
    t.mock.timers.tick(20);
    return empty.read();
  };
  assert.equal(await readDrawn(read, HELD, { ...PACE, most: 50 }), EMPTY);
  assert.equal(empty.times(), 3);
});

void test("a page the person leaves while it is read gives nothing, whatever was read", async () => {
  for (const after of [0, 1, 2]) {
    const page = answers([EMPTY, DRAWN, DRAWN]);
    const hold = { stands: () => page.times() <= after };
    assert.deepEqual(await readDrawn(page.read, hold, PACE), { refused: "away" });
  }
});

void test("Stop ends the read of a page that never stays the same", async () => {
  const stop = new AbortController();
  const read = () => {
    stop.abort();
    return Promise.resolve(EMPTY);
  };
  assert.deepEqual(await readDrawn(read, HELD, { ...PACE, stop: stop.signal }), {
    refused: "cancelled",
  });
});
