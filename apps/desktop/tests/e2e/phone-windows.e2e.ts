// What a tab hears of the phone companion's tap, text and key, and which pictures it gives, while
// the app's window is out of sight (ARCHITECTURE §8). The phone is not built. These tests send
// what it would send, bare and through the engine's one way in (remote-press.ts), and pin what
// Chromium and the browser engine do with it.
// Its windows share one corner of the screen, so one test runs after another.
import assert from "node:assert/strict";
import { after, test, type TestContext } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const PLACES = ["never-shown", "in-view", "put-away", "minimized", "covered"] as const;
type Place = (typeof PLACES)[number];

const at = (place: Place) => `${forms.pageUrl("greenhouse")}#${place}`;

// Sent bare, a tap and a key of Electron's count as the person's press, heard or not. Text never counts.
const COUNTED = { tap: true, text: false, key: true };
const EVERYTHING = {
  counted: COUNTED,
  heard: [
    "mousedown first_name",
    "input first_name",
    "keydown first_name Backspace",
    "input first_name",
  ],
  value: "Mira",
};
const TAPPED = "mousedown first_name";
const TYPED = [TAPPED, "input first_name"];

// In the frame from another site, once the page is told it has the focus.
const FRAME = {
  tap: {
    byPage: { counted: true, frame: [TAPPED], page: [] },
    byFrame: { counted: true, frame: [TAPPED] },
  },
  text: { byPage: { counted: false, frame: TYPED }, byFrame: { counted: false, frame: TYPED } },
  key: {
    // It counts as a press, though nothing hears it.
    byElectron: { counted: true, frame: [TAPPED] },
    byFrame: {
      counted: false,
      frame: [TAPPED, "keydown first_name Backspace", "input first_name"],
    },
  },
};

/** What a page told nothing hears: nothing when it never drew. */
const UNTOLD: Readonly<Record<Place, unknown>> = {
  "never-shown": { seen: "hidden", counted: COUNTED, heard: [], value: "" },
  "in-view": { seen: "visible", ...EVERYTHING },
  "put-away": { seen: "hidden", ...EVERYTHING },
  minimized: { seen: "hidden", ...EVERYTHING },
  covered: { seen: "hidden", ...EVERYTHING },
};

// Chromium finds the frame under a tap by what it last drew, so a tap after a scroll that it did
// not draw lands on the page around the frame.
const BESIDE = { frame: [], page: ["mousedown iframe"] };
const UNTOLD_FRAME: Readonly<Record<Place, unknown>> = {
  "never-shown": { frame: [], page: [] },
  "in-view": { frame: [TAPPED], page: [] },
  "put-away": BESIDE,
  minimized: BESIDE,
  covered: BESIDE,
};

// The engine's one way in: a tap and a key it can tell were heard count, and nothing else does.
const HEARD = { answer: "sent", counted: true };
const NO_PRESS = { answer: "sent", counted: false };
const BY_PHONE = { tap: HEARD, text: NO_PRESS, key: HEARD, value: "Mira" };
const IN_FRAME = { ...BY_PHONE, key: NO_PRESS };

for (const place of PLACES)
  void test(
    `${place}: a tab hears the phone's tap, text and key once told it has the focus`,
    LIMIT,
    async () => {
      const seen = await phoneInHost(freshFolder(`phone-${place}`), at(place), "phone-input");
      const told = { seen: "visible", ...EVERYTHING };
      assert.deepEqual(seen, {
        untold: UNTOLD[place],
        told,
        // The agent's reader tells the page the same.
        agent: told,
        untoldFrame: UNTOLD_FRAME[place],
        frame: FRAME,
        agentsFrame: FRAME,
        byPhone: { page: BY_PHONE, agentsPage: BY_PHONE, frame: IN_FRAME, agentsFrame: IN_FRAME },
      });
    },
  );

const Rates = Schema.Struct({
  answered: Schema.Number,
  unanswered: Schema.Number,
  draws: Schema.Number,
});
const readPictures = Schema.decodeUnknownSync(
  Schema.Struct({
    untold: Rates,
    told: Schema.Struct({
      ...Rates.fields,
      shot: Schema.Struct({ alone: Schema.Boolean, drawn: Schema.Boolean }),
      shots: Schema.Number,
    }),
    agent: Rates,
  }),
);

// Loose, as a busy computer draws less often. The test tells the numbers it saw.
const FEW = 5;
const MANY = 10;

/** A page that draws gives many pictures, and few to a phone that says of none that it came. */
function streams({ answered, unanswered }: typeof Rates.Type, what: string): void {
  assert.ok(answered >= MANY, `${what} gave ${answered} pictures`);
  assert.ok(unanswered > 0 && unanswered <= FEW, `${what} gave ${unanswered} unanswered pictures`);
}

function tellRates(t: TestContext, place: Place, seen: ReturnType<typeof readPictures>): void {
  for (const [who, { answered, unanswered }] of Object.entries(seen))
    t.diagnostic(`${place}, ${who}: ${answered} pictures a second, ${unanswered} unanswered`);
  t.diagnostic(`${place}: ${seen.told.shots} single pictures a second`);
}

for (const place of PLACES)
  void test(
    `${place}: a tab gives moving pictures once told it has the focus`,
    LIMIT,
    async (t) => {
      const seen = readPictures(
        await phoneInHost(freshFolder(`pictures-${place}`), at(place), "phone-pictures"),
      );
      tellRates(t, place, seen);
      if (place === "in-view") streams(seen.untold, "the page as it is");
      else {
        // The one picture is what the tab drew last, however much the page moved since.
        const last = place === "never-shown" ? 0 : 1;
        assert.deepEqual(seen.untold, { answered: last, unanswered: last, draws: 0 });
      }
      streams(seen.told, "the page told of the focus");
      // The agent's reader hears of no picture, so it answers none, and the phone sets the pace.
      streams(seen.agent, "the page the agent reads");
      // A single picture of a tab put away waits until Electron asks for a drawing.
      assert.deepEqual(seen.told.shot, { alone: place !== "put-away", drawn: true });
      assert.ok(seen.told.shots >= FEW);
    },
  );

void test(
  "a phone that takes a tab's debugger itself, past pictures.ts, keeps the agent's reader out",
  LIMIT,
  async () => {
    const folder = freshFolder("phone-share");
    assert.deepEqual(await phoneInHost(folder, forms.pageUrl("greenhouse"), "phone-share"), {
      // The agent cannot read a tab whose debugger the phone took.
      phoneFirst: "TypeError: Debugger is already attached to the target",
      // The end of the agent's reader ends the phone's pictures.
      agentFirst: { during: true, attached: false },
    });
  },
);

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
