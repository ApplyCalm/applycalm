// The drop-down lists of a page on the person's phone (ARCHITECTURE §8): the list stays shut on the
// computer, its options go to the phone, and a choice counts as no press, so no form leaves on one.
// Every window here stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const on = (label: string) => ({ label, disabled: false });
const off = (label: string) => ({ label, disabled: true });
const CITIES = [on("London"), off("Leeds"), on("القاهرة"), on("大阪市")];
const SHIFTS = [
  on("No shift"),
  { ...on("Early"), group: "Weekdays" },
  { ...off("Early"), group: "Weekends" },
];
const KEPT = ["mousedown", "city", true];
const CHOSE = [
  ["input", "city"],
  ["change", "city"],
];
const CUT = { some: true, all: false, chosen: null, cut: true, fits: true };
const LONG = { labels: CUT, many: CUT, whole: { ...CUT, all: true, chosen: 4999, cut: false } };
/** A list that shows its options in the page takes the press itself. */
const IN_PAGE = [
  ["mousedown", "rake", false],
  ["input", "tools"],
  ["change", "tools"],
];

/** Each password field takes the tap, and says what it is for. */
const SECRET = [
  ["sent", "password"],
  ["sent", "password"],
];

void test(
  "a list opens on the phone, stays shut on the computer and takes a choice",
  LIMIT,
  async () => {
    const seen = await phoneInHost(
      freshFolder("phone-lists"),
      forms.pageUrl("phone-lists"),
      "phone-lists",
    );
    const none = { answer: "sent", list: null, types: "none" };
    assert.deepEqual(seen, {
      secret: SECRET,
      each: {
        seen: {
          // The hint cannot be chosen, so it is no option.
          city: { ...none, list: { chosen: null, options: CITIES, cut: false }, focus: "city" },
          shift: {
            ...none,
            list: { chosen: 2, options: SHIFTS, cut: false },
            focus: "shift",
          },
          tools: { ...none, focus: "tools" },
          off: { ...none, focus: "" },
          name: { ...none, types: "text", focus: "name" },
        },
        events: [KEPT, ["mousedown", "shift", true], ...IN_PAGE, ["mousedown", "name", false]],
      },
      chosen: {
        pressed: true,
        answers: ["gone", "gone", "sent", "sent"],
        counts: false,
        value: "大阪市",
        focused: 3,
        events: [KEPT, ...CHOSE],
      },
      changed: {
        relabelled: ["gone", ""],
        regrouped: ["gone", "Early"],
        replaced: ["gone", "Oslo"],
        removed: ["gone", null],
        turnedOff: ["gone", ""],
        otherList: ["gone", ""],
        otherPage: ["gone", ""],
        handedBack: ["gone", ""],
        agents: ["agents-tab", ""],
        handedBackBetween: ["gone", ""],
        leftBetween: ["no-control", ""],
        agentsBetween: ["agents-tab", ""],
      },
      hidden: { option: ["gone", ""], undrawn: ["gone", ""], group: ["gone", "Early"] },
      // What a phone gets always fits in a message, and says when it is not the whole list.
      long: LONG,
      sends: { gave: "sent", end: "held" },
      framed: {
        answer: "sent",
        chosen: "sent",
        byKey: 0,
        types: "password",
        value: "London",
        events: [KEPT, ...CHOSE, ["mousedown", "name", false]],
      },
    });
  },
);

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
