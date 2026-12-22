// The boxes a page opens with alert() and confirm(), on a real Chromium tab: the person answers one
// that comes while they have the tab, and the agent's are answered with Cancel and told to it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { boxesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const SEND = "Send your application to Orchard Lane?";
const CLEAR = "Clear the form?";
const WELCOME = "Welcome. This form closes on Friday.";
const THANKS = "Thank you, Mira Haddad. Write 10-2000 characters.";
const TITLE = "Shift lead - Orchard Lane";
const asked = ["confirm", SEND];

/** An act tells only that the page opened a box. Its words wait for the next read. */
const acted = { acted: true };
const opened = { ...acted, openedBox: true };

void test(
  "a page's box is the person's to answer in their tab, and Cancel in the agent's",
  LIMIT,
  async () => {
    const seen = await boxesInHost(freshFolder("boxes"), forms.pageUrl("boxes"));
    assert.deepEqual(seen, {
      // The person's Submit after a turn, with the agent's reader still connected.
      ok: { read: TITLE, asked, ended: "/applications" },
      cancel: { read: TITLE, asked, ended: "Not sent" },
      agent: {
        welcome: [[TITLE, WELCOME], [TITLE]],
        typed: [opened, [TITLE, THANKS]],
        pressed: [opened, [TITLE, "Go on without a phone number?"], "Cancel"],
        drawn: 0,
      },
      // The last five of a page that says on and on, each cut.
      often: {
        connected: TITLE,
        read: TITLE,
        told: Array.from({ length: 5 }, () => ["Reminder", 301]),
        drawn: 0,
      },
      // A box open before the agent's reader connects, as the page is parsed and once it is.
      parsing: { words: WELCOME, held: ["page_box"], after: TITLE },
      later: { words: CLEAR, held: ["page_box"], after: TITLE },
      handedBack: { heard: ["no act", "page_box", TITLE], answered: "OK" },
      movedOn: {
        held: { refused: "page_box" },
        stays: ["Cancel", ""],
        moved: true,
        after: TITLE,
      },
      ending: "?moved",
      closed: false,
      // What Electron offers on a page's second box, in the first tab and in one its page opened.
      stops: [
        [true, "No more of these"],
        [true, "No more of these"],
      ],
      child: { agents: [[TITLE, 1], 0], held: "page_box", asked: SEND, ended: "/applications" },
      frame: {
        apart: true,
        agents: [[TITLE, WELCOME], 0],
        held: "page_box",
        asked: CLEAR,
        answered: "OK",
      },
      left: 0,
    });
    // One Submit of the person's in the first tab, and one in the tab the page opened.
    assert.equal(forms.requests.filter(({ submit }) => submit).length, 2);
  },
);

void test(
  "a box is the agent's only on a tab its turn uses, and holds what it needs of that tab alone",
  LIMIT,
  async () => {
    const seen = await boxesInHost(freshFolder("owners"), forms.pageUrl("boxes"), "box-owners");
    const persons = [CLEAR, "OK"];
    assert.deepEqual(seen, {
      duringOther: persons,
      besideAgent: { before: ["Cancel", 0], onShow: persons, act: opened, pressed: persons },
      byAgent: {
        heard: [
          [TITLE, WELCOME],
          [TITLE, THANKS],
        ],
        drawn: 0,
      },
      refusedActs: {
        refused: [
          { refused: "unknown_element" },
          { refused: "no_such_option" },
          { handoff: "button_needs_human" },
        ],
        still: persons,
        done: acted,
        taken: ["Cancel", 0],
        ticked: acted,
        // In the label of another field too.
        tickTakes: ["Cancel", 0],
      },
      nextTurn: { pressed: persons, next: ["Cancel", 0] },
      elsewhere: {
        apart: true,
        connecting: "page_box",
        connected: TITLE,
        beside: [TITLE, opened],
      },
      actsMeanwhile: { held: { refused: "page_box" }, after: acted },
      takenAgain: [true, true],
      readAgain: { held: "page_box", after: TITLE, attached: true },
      // Neither closed nor crashed by its own word, with its main frame gone.
      frameGone: [false, false, false],
      throwingStep: ["ran", ["A made-up step failed"]],
      left: 0,
    });
  },
);

void test(
  "a read tells a box's words only on a page that shows the agent all it holds",
  LIMIT,
  async () => {
    const seen = await boxesInHost(freshFolder("words"), forms.pageUrl("box-values"), "box-words");
    const words = [TITLE, "Write 10-2000 characters."];
    const came = [TITLE, 1];
    assert.deepEqual(seen, {
      plain: [opened, words, [TITLE]],
      // A field only the person fills, empty, hidden, known by its autocomplete, or gone by now.
      empty: [opened, came, [TITLE]],
      hidden: [opened, came, [TITLE]],
      birth: [opened, came, [TITLE]],
      gone: [opened, came, [TITLE]],
      kept: [opened, came, [TITLE]],
      digits: [opened, came],
      letters: [opened, came],
      // The page that opened the box, or its frame, has moved on.
      movedAway: came,
      frameMoved: came,
      frameStays: words,
      fromNowhere: came,
      usedSince: [opened, came],
      failedRead: [["page_box"], words],
      atOnce: [[TITLE], opened, opened, [...words, "Write 10-2000 characters."], opened],
      left: 0,
    });
  },
);

void test(
  "the person's OK to a question their press opened counts as their press for the form that follows",
  LIMIT,
  async () => {
    const seen = await boxesInHost(freshFolder("oks"), forms.pageUrl("boxes"), "box-oks");
    const sent = "sent to /applications";
    assert.deepEqual(seen, {
      submit: sent,
      ok: sent,
      // An alert asks nothing, and Escape closes it as its OK does.
      alert: "stopped",
      twice: sent,
      cancel: "stopped",
      later: "stopped",
      neverPressed: "stopped",
      longPressed: "stopped",
      handedBack: "stopped",
      // A press after Hand back ends nothing of it, and one more press while the box waits is fine.
      takenAgain: "stopped",
      pressedAgain: sent,
      agentDrives: "stopped",
      agentMoved: "stopped",
      otherTab: [sent, "stopped"],
      left: 0,
    });
  },
);
