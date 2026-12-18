// The look Settings gives every tab of the browser (docs/t3/browser-panels.md, part 3), in tabs of
// tab-host.ts. The app is dark, so a page told light was told so by its tab's look.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { lookAllInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const List = Schema.Array(Schema.Unknown);
const Tabs = Schema.Struct({ looks: List, dark: List, held: List });
const Marked = Schema.Struct({ ...Tabs.fields, marked: Schema.String });
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    interrupted: Schema.Unknown,
    detached: Schema.Unknown,
    source: Schema.Unknown,
    closedSource: Schema.Unknown,
    reloadedSource: Schema.Unknown,
    recovered: Schema.Unknown,
    reloaded: Schema.String,
    first: Schema.Struct({
      readyAtStart: Schema.Boolean,
      destinations: List,
      loadingBeforeReady: Schema.Boolean,
      schemes: Schema.String,
      history: List,
      addresses: List,
    }),
    unplaced: Marked,
    own: Marked,
    followed: Marked,
    ownAgain: Marked,
    over: Marked,
    closing: Schema.Struct({
      closedHeld: Tabs,
      closedFree: Tabs,
      closedAsTold: Tabs,
      atEnd: Schema.Struct({ kept: Schema.Boolean, pictured: Schema.Boolean }),
    }),
  }),
);
// The run, started once for the tests below.
let ran: Promise<unknown> | undefined;
const run = () =>
  (ran ??= lookAllInHost(freshFolder("tab-look-all"), forms.pageUrl("told-scheme")));
const seen = async () => readSeen(await run());

void test("the first page sees only Light, and Back has no earlier page", LIMIT, async () => {
  const address = forms.pageUrl("told-scheme");
  assert.deepEqual((await seen()).first, {
    readyAtStart: true,
    destinations: [address],
    loadingBeforeReady: false,
    schemes: "Schemes told: light.",
    history: [address],
    addresses: [address],
  });
});

void test(
  "an expired start opens no site, and a download leaves no page to read or go back to",
  LIMIT,
  async () => {
    const address = forms.pageUrl("told-scheme");
    assert.deepEqual((await seen()).interrupted, {
      expired: { failed: "ERR_TIMED_OUT" },
      download: "cv.pdf",
      empty: { refused: "no_page" },
      destinations: [new URL("/cv.pdf", address).href, address],
      back: false,
      schemes: "Schemes told: light.",
      reports: [address],
    });
  },
);

void test(
  "a search result sees the first tab’s Light choice from its first script",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).source, {
      readyAtStart: true,
      schemes: "Schemes told: light.",
      back: false,
      reports: [forms.pageUrl("told-scheme")],
    });
  },
);

void test(
  "a search result never starts after its window closes during startup",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).closedSource, { closed: true, started: [] });
  },
);

void test("a queued Reload leaves the search result opening in Light", LIMIT, async () => {
  assert.deepEqual((await seen()).reloadedSource, {
    readyAtStart: true,
    schemes: "Schemes told: light.",
    back: false,
    reports: [forms.pageUrl("told-scheme")],
  });
});

void test("Reload tries the first site again when it failed to open", LIMIT, async () => {
  assert.equal((await seen()).reloaded, "http://127.0.0.1:9/");
});

void test("losing colour confirmation stops the first site until Reload", LIMIT, async () => {
  assert.deepEqual((await seen()).detached, {
    beforeReload: { failure: "ERR_FAILED", started: [] },
    started: [forms.pageUrl("told-scheme")],
    schemes: "Schemes told: light.",
    back: false,
  });
});

void test(
  "after a download and a renderer crash the first site opens in Light",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).recovered, { schemes: "Schemes told: light.", back: false });
  },
);

// Each reading is of the first tab, then of the two tabs its page opened. `dark` says whether the
// page is told to prefer dark, `held` whether the look holds its debugger, and `marked` is the
// look the tabs reported last, which the More menu marks.
void test(
  "a look for every tab reaches each one while the browser is placed nowhere",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).unplaced, {
      looks: ["light", "light", "light"],
      dark: [false, false, false],
      held: [true, true, true],
      marked: "light",
    });
  },
);

void test("a look for every tab takes the place of a look one tab was given", LIMIT, async () => {
  const { own, followed, ownAgain, over } = await seen();
  // The second tab, on show, was given Dark, and the others kept the Light all were given.
  assert.deepEqual(own, {
    looks: ["light", "dark", "light"],
    dark: [false, true, false],
    held: [true, true, true],
    marked: "dark",
  });
  // All were given System: each follows the dark app, and the look holds no debugger.
  assert.deepEqual(followed, {
    looks: ["system", "system", "system"],
    dark: [true, true, true],
    held: [false, false, false],
    marked: "system",
  });
  // The second was given Light, and then all were given Dark.
  assert.deepEqual(ownAgain, {
    looks: ["system", "light", "system"],
    dark: [true, false, true],
    held: [false, true, false],
    marked: "light",
  });
  assert.deepEqual(over, {
    looks: ["dark", "dark", "dark"],
    dark: [true, true, true],
    held: [true, true, true],
    marked: "dark",
  });
});

// The run itself fails when a telling reaches for a tab that is gone, so this reads what is left.
void test(
  "a tab that closes as every tab is given a look leaves the others told",
  LIMIT,
  async () => {
    const told = { looks: ["light", "light"], dark: [false, false], held: [true, true] };
    // The tab that closed was one the look held, then one on System, then one the look held
    // where the look for every tab was asked first as its session ended. A look asked for the
    // first as its session ended went to no other tab, and no other tab's picture came for it.
    const atEnd = { kept: true, pictured: false };
    const closed = { closedHeld: told, closedFree: told, closedAsTold: told };
    assert.deepEqual((await seen()).closing, { ...closed, atEnd });
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
