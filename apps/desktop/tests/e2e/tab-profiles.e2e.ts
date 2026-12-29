// The browser's profiles (ARCHITECTURE §4.1), in tabs of tab-host.ts: each has its own cookies, and
// a new one has every lock the first has.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { profilesInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const Looks = Schema.Struct({
  setUp: Schema.Array(Schema.String),
  ownSession: Schema.Boolean,
  childShares: Schema.Boolean,
  asked: Schema.Unknown,
  childAsked: Schema.Unknown,
  chrome: Schema.Boolean,
  childChrome: Schema.Boolean,
  download: Schema.String,
});
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    first: Looks,
    work: Looks,
    cookies: Schema.Unknown,
    sites: Schema.Unknown,
    erased: Schema.Unknown,
    late: Schema.Unknown,
    kept: Schema.Unknown,
    discarded: Schema.Unknown,
    folders: Schema.Unknown,
    stored: Schema.Boolean,
  }),
);
// The run, started once for the tests below.
let ran: Promise<unknown> | undefined;
const seen = async () =>
  readSeen(await (ran ??= profilesInHost(freshFolder("tab-profiles"), forms.pageUrl("account"))));

// Whatever sets up the first profile's session, now or in a later build, must set up each other
// one's too. The engine's own call is named, so an empty list on both sides fails.
void test("a new profile's session gets every setting the first one's gets", LIMIT, async () => {
  const { first, work } = await seen();
  assert.deepEqual(work.setUp, first.setUp);
  for (const call of [
    "on will-download",
    "setPermissionCheckHandler",
    "setPermissionRequestHandler",
    "webRequest.onBeforeRequest",
    "webRequest.onBeforeSendHeaders",
  ])
    assert.ok(work.setUp.includes(call), `${call} is missing: ${work.setUp.join(", ")}`);
});

void test(
  "a page and a tab it opens have the locks of a first profile's in a new one",
  LIMIT,
  async () => {
    const { first, work } = await seen();
    assert.deepEqual(work, first);
    assert.deepEqual(first, {
      ...first,
      ownSession: true,
      childShares: true,
      asked: ["denied", false],
      childAsked: ["denied", false],
      chrome: true,
      childChrome: true,
      download: "cv.pdf",
    });
  },
);

void test(
  "a sign-in in one profile is unknown to the other, each in its own folder",
  LIMIT,
  async () => {
    const { cookies, folders, stored } = await seen();
    assert.deepEqual(
      { cookies, folders, stored },
      { cookies: [1, 0], folders: [true, true], stored: true },
    );
  },
);

void test("Remove names the sites of its profile and deletes theirs alone", LIMIT, async () => {
  const { sites, erased, late, kept } = await seen();
  const site = new URL(forms.pageUrl("account")).hostname;
  assert.deepEqual({ sites, erased }, { sites: [[site], [site]], erased: [[], [site]] });
  assert.deepEqual(late, [site], "a delete that comes too late takes nothing");
  assert.equal(kept, null, "the page finds nothing it kept there before");
});

void test(
  "tabs that are thrown away leave no page, no view and no report behind",
  LIMIT,
  async () => {
    // The views left are of the first profile's tab and of the one its page opened.
    assert.deepEqual((await seen()).discarded, { left: [2, 0], reports: 0, views: 2 });
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
