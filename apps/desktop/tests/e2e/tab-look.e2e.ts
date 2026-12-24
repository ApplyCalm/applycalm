// The look the person chooses for a tab's pages (docs/t3/browser-panels.md, part 3), in a tab of
// tab-host.ts. The app is dark, so a page told light was told so by the tab's look.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { lookInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const List = Schema.Array(Schema.Unknown);
const Picture = Schema.Struct({ scale: Schema.Array(Schema.Number), corner: List });
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    system: Schema.Struct({ look: Schema.String, held: List }),
    inherited: Schema.String,
    before: List,
    reached: Schema.Boolean,
    whileRead: List,
    changes: List,
    asked: List,
    after: List,
    kept: List,
    moved: List,
    back: List,
    form: Schema.Unknown,
    atStart: List,
    followed: List,
    lightened: List,
    outside: Schema.Struct({ again: List, told: List, kept: List, afterClose: List }),
    released: Schema.Struct({ told: List, held: List }),
    sent: List,
    closing: Schema.Struct({ byRelay: List, reached: Schema.Boolean, held: List }),
    whileTold: List,
    whilePictured: List,
    inGap: List,
    shared: Schema.Unknown,
    handed: Schema.Struct({
      taken: List,
      twice: Schema.Boolean,
      left: List,
      told: List,
      held: List,
    }),
    media: Schema.Struct({
      asked: List,
      darkened: List,
      unnamed: Schema.String,
      lightened: List,
      after: List,
    }),
    crashed: Schema.Struct({
      afterReader: List,
      onItsWay: List,
      picture: Schema.String,
      said: Schema.String,
      afterLook: List,
    }),
    pictures: Schema.Struct({
      pictures: Schema.Array(Picture),
      kept: List,
      reached: Schema.Boolean,
      freed: List,
      twoAsked: Schema.Number,
      left: List,
    }),
  }),
);
// The run, started once for the tests below.
let ran: Promise<unknown> | undefined;
const run = () => (ran ??= lookInHost(freshFolder("tab-look"), forms.pageUrl("employer")));
const seen = async () => readSeen(await run());

// Each reading is of the first tab's page, of its frame from another site, then of the tab it
// opened, and says whether that page is told to prefer dark.
const ALL_LIGHT = [false, false, false];
// The first tab is told dark and the tab it opened keeps its own light look.
const FIRST_DARK = [true, true, false];
// The features of Playwright's media command, in its order (playwright-core, _updateEmulateMedia).
const PLAYWRIGHTS = "prefers-color-scheme prefers-reduced-motion forced-colors prefers-contrast";

void test("a tab on the System look has no debugger of the app's on it", LIMIT, async () => {
  // Before a read, and after one.
  assert.deepEqual((await seen()).system, { look: "system", held: [false, false] });
});

void test(
  "a light tab in a dark app tells its page, its frame and the tab it opens light",
  LIMIT,
  async () => {
    const { inherited, before, reached, whileRead, changes, after: afterRead, kept } = await seen();
    // The reader took the look's debugger as it was, so the page was sent no command but
    // Playwright's own, and each of those named its scheme, which the relay changes for the look's.
    assert.deepEqual((await seen()).asked, [PLAYWRIGHTS]);
    assert.deepEqual(
      { inherited, before, reached, whileRead, changes, after: afterRead, kept },
      {
        inherited: "light",
        before: ALL_LIGHT,
        // The agent's read reached the form in the frame.
        reached: true,
        whileRead: ALL_LIGHT,
        // Neither tab's page heard another scheme as the agent's reader took its debugger.
        changes: [[], []],
        after: ALL_LIGHT,
        // The app holds both tabs' debuggers again once the reader let go.
        kept: [true, true],
      },
    );
  },
);

void test("the look stays when the tab moves to another site and comes back", LIMIT, async () => {
  const { moved, back, form } = await seen();
  // On the other site the frame is of the page's own site. Back, it is a new frame of another
  // site, and its form loaded.
  assert.deepEqual(
    { moved, back, form },
    { moved: [false, false], back: [false, false], form: true },
  );
});

void test("a look chosen while the agent reads reaches the page and its frame", LIMIT, async () => {
  const { atStart, followed, lightened, sent } = await seen();
  assert.deepEqual(
    { atStart, followed, lightened, sent },
    {
      // Dark was chosen as the read started.
      atStart: FIRST_DARK,
      lightened: ALL_LIGHT,
      // System chosen after Light, in a dark app.
      followed: FIRST_DARK,
      // The schemes that reached the page, a frame's own session and the opened tab, in the order
      // sent. A frame is told none, and follows the page that frames it.
      sent: [["light", "dark", "light", "", "light"], [""], ["light"]],
    },
  );
});

void test("the look holds after the debugger is taken away from the reader", LIMIT, async () => {
  assert.deepEqual((await seen()).outside, {
    // One turn of the loop after the detach.
    // Nothing holds it inside the detach, and the look holds it one turn later.
    again: [false, true],
    told: ALL_LIGHT,
    kept: [true, true],
    // The reader closed after that, and took neither debugger from the look.
    afterClose: [true, true],
  });
});

void test(
  "back on System the first tab lets its debugger go, and the opened tab keeps its look",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).released, { told: FIRST_DARK, held: [false, true] });
  },
);

// The run itself fails when the look reaches for a tab that is gone, so this reads what is left.
void test(
  "a tab that closes while its look or the reader holds it leaves the first tab read and held",
  LIMIT,
  async () => {
    const { closing, whileTold, whilePictured } = await seen();
    assert.deepEqual(closing, { byRelay: [true], reached: true, held: [true] });
    // After a tab closed with a telling on its way, and five closed as soon as they opened.
    assert.deepEqual(whileTold, [true]);
    // A tab that closed with a picture of its page on its way gave none, and none to each of two
    // asked at once between the end of its session and its own end: a light tab, then one on System.
    assert.deepEqual(whilePictured, ["none", "none", "none", "none", "none", "none"]);
  },
);

void test(
  "a look chosen as the reader takes the debugger or lets it go is told before the choice ends",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).handed, {
      // The reader holds the debugger, and no telling is on its way once Light was chosen.
      taken: [true, 0],
      // The reader cannot take a debugger it holds.
      twice: true,
      left: [false, 0],
      // The page is light after each choice, in a dark app.
      told: [false, false],
      held: [true],
    });
  },
);

void test(
  "what Playwright asked of the page's media stays as the look changes, and its scheme never comes",
  LIMIT,
  async () => {
    // Each reading is whether the page is told dark, then whether it is told forced colours.
    assert.deepEqual((await seen()).media, {
      // Playwright asked for dark and forced colours of a light tab.
      asked: [false, true],
      darkened: [true, true],
      // A command for a session with an empty name, which Electron refuses to send.
      unnamed: "refused",
      lightened: [false, true],
      // The reader closed, and its forced colours went with it.
      after: [false, false],
    });
  },
);

void test("a look holds through a crash of the tab's renderer", LIMIT, async () => {
  // Each reading is whether the page is told dark, then whether the look holds its debugger.
  assert.deepEqual((await seen()).crashed, {
    // The reader of a light tab closed while the renderer was gone, and the page loaded again.
    afterReader: [false, true],
    // A picture on its way as the renderer went gave none at once, before a page drew again.
    onItsWay: ["none", "loaded"],
    // Asked of the page while its renderer was gone again.
    picture: "none",
    // The tab reported Dark as soon as it was chosen, with no renderer yet to tell.
    said: "dark",
    // Dark was chosen while the renderer was gone, and the page loaded again.
    afterLook: [true, true],
  });
});

// The More menu opens over a still picture of the page (DESIGN.md, the browser pane).
void test(
  "a picture of the page comes whoever holds the tab's debugger, and leaves the holder as it was",
  LIMIT,
  async () => {
    // One asked for with the tab's view hidden and placed again after, one with the look holding
    // the debugger, one with the relay, one with nothing, one as the relay takes it, one as the
    // relay lets it go, and two asked for at once.
    const { pictures, ...holders } = (await seen()).pictures;
    assert.equal(pictures.length, 8);
    for (const picture of pictures) {
      const [across, down] = picture.scale;
      // The whole page and no more: as many pixels to one of the tab's across as down.
      assert.ok(across !== undefined && across >= 1 && across === down, String(picture.scale));
      // The page sets no background, so its corner is the tab's white base.
      assert.deepEqual(picture.corner, [255, 255, 255, 255]);
    }
    // Two asked for at once are two captures: neither let the debugger go under the other.
    assert.deepEqual(holders, {
      kept: [true],
      reached: true,
      freed: [false],
      twoAsked: 2,
      left: [false],
    });
    // One asked for before the look took back a debugger taken from outside: none comes and
    // nothing attaches for it, and a turn later the look holds the debugger again.
    assert.deepEqual((await seen()).inGap, ["none", false, true]);
  },
);

void test(
  "a sharer of the debugger keeps it whoever else comes and goes, and hears of each change",
  LIMIT,
  async () => {
    assert.deepEqual((await seen()).shared, {
      // Its own, the agent's reader that took it as it was, its own again once the reader closed,
      // and again after it was taken from outside. Then a second sharing of a light tab.
      heard: ["own, new", "relay, same", "own, new", "own, new", "own, new"],
      twice: true,
      reached: true,
      afterReader: [true],
      light: false,
      // Back on System in a dark app, with the debugger still held after a picture.
      afterLook: [true, true],
      inGap: ["none", false],
      taken: [true],
      // Held while the last picture was on its way, and free once it came.
      atEnd: [true, true, false],
      lookKeeps: [true],
      left: [false],
    });
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
