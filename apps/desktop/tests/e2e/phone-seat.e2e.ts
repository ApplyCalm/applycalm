// Who may touch the live tab from a phone (ARCHITECTURE §8): one phone at a time, which took the tab
// itself, and none once anything ended that. Each end voids the phone's last press but a lost
// connection, and gives the tab its own width back. Every window here stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const MINE = [true, null];
const NOT_MINE = [false, null];
const [ON_PHONE, ON_COMPUTER] = [390, 520];
/** The phone may touch nothing, and the tab has the computer's width. */
const over = (tap: string) => ({ tap, touched: false, holds: false, width: ON_COMPUTER });

const ON_TAB = ["reload", "goBack", "goForward", "sendHeldForm", "handBack"];
const REFUSED = ON_TAB.map((name) => [name, "refused"]);
/** Send it alone gets the tab the phone holds, and Hand back runs once it holds none. */
const [SENDS, GIVEN_BACK] = [
  [true, false, true],
  [false, false, false],
];
const HELD = { application: "7", form: "4f0c1a52-9d3e-4b7a-8c60-2e5d9b1f7a34" };

const SEEN = {
  uses: {
    first: NOT_MINE,
    without: "noControl",
    untouched: 0,
    took: true,
    held: MINE,
    width: ON_PHONE,
    tap: "sent",
    takesText: true,
    password: null,
    typed: "sent",
    erased: "sent",
    value: "Mira صباح 大",
    never: "oldPicture",
  },
  fields: {
    kept: [true, true, false, false],
    value: "Noor \u0635\u0628\u0627\u062dHa",
    // What was there before ends as the text does, and none of it is the phone's to take back.
    full: [
      [false, "Ada"],
      [false, "aaa"],
    ],
    twice: true,
    lineEnds: [false, false],
    email: [true, false, "a@Xb"],
    elsewhere: false,
    password: [true, true],
  },
  ends: {
    unwatched: over("otherTab"),
    removed: over("otherTab"),
    gone: over("otherTab"),
    ownSetup: over("ownSetup"),
    agent: over("noControl"),
    reading: over("noControl"),
    handedBack: over("noControl"),
    // The tab is another application's now, so the phone watches it no more.
    otherJob: over("otherTab"),
    givenBack: over("noControl"),
    otherPhone: over("noControl"),
  },
  points: [[true, MINE], [[false, "pointing"], "pointing", 0], [MINE, "sent", 1], false],
  presses: {
    held: ["sent", "left"],
    lost: ["sent", "left"],
    removed: ["sent", "held"],
    ownSetup: ["sent", "held"],
    givenBack: ["sent", "held"],
  },
  fromAgent: {
    typed: "agentsTab",
    late: "oldPicture",
    before: 0,
    first: "took",
    untouched: 0,
    taken: 1,
    second: "sent",
    others: "noControl",
    takes: false,
  },
  answers: {
    tap: "sent",
    labels: ["London", "Leeds", "القاهرة", "大阪市"],
    chose: "sent",
    closed: null,
    again: "gone",
    entered: "sent",
    chosen: 3,
    value: "大阪市",
    box: ["confirm", "Leave?"],
    said: ["gone", "sent", "gone"],
    over: null,
    page: true,
  },
  holdsForm: {
    size: [ON_COMPUTER, 420],
    took: true,
    tap: "oldPicture",
    typed: "oldPicture",
    resized: ON_PHONE,
    isAnother: true,
    late: "oldPicture",
    untouched: 0,
    back: "sent",
  },
  calls: {
    before: REFUSED,
    other: ["takeControl", "refused"],
    takes: ["takeControl"],
    others: [
      ["sendHeldForm", "refused"],
      ["handBack", "refused"],
    ],
    during: [
      ["reload", ["reload", true]],
      ["goBack", ["back", true]],
      ["goForward", ["forward", true]],
      ["sendHeldForm", ["sendHeldForm", HELD, SENDS]],
      ["handBack", ["handBack", "7", GIVEN_BACK]],
    ],
    after: REFUSED,
  },
};

void test("one phone holds the tab, until anything ends that", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-seat"),
    forms.pageUrl("phone-lists"),
    "phone-seat",
  );
  assert.deepEqual(seen, SEEN);
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
