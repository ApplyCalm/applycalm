// Ways a form could leave without the person's own press that the hold once missed, on a real
// Chromium tab with no playbook (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { gapsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const COPY = "nickname=Miri+Haddad&7=Dusk";
const FORM = `${COPY}&go=next`;
/** What the site got of each form that its page sent in several ways, for one yes of the person's. */
const NAMED = {
  // The browser's own form, in place of a copy as JSON and one without the button pressed.
  copies: [FORM],
  // Another answer makes another form, so both go.
  differs: ['{"nickname":"Samira Haddad","7":"Dusk"}', FORM],
  // Of two tries by a script, the one that names the button, though the other is newer.
  scripts: [FORM],
  // A button whose value has a line break.
  breaks: [`${FORM}%0D%0Astep`],
  // The browser sends no form for the button of a dialog, so its name there is an answer.
  talks: [FORM, COPY],
  // The person's own Submit, which names the button, takes the place of a copy that waits.
  person: [FORM],
  // What a script saves without the button, as the person presses anything, sends no form that waits:
  // the browser's own, or one by a script.
  turned: [COPY, FORM],
  kept: [COPY, FORM],
};

/** What the site got at its other addresses, in the order of their names. */
const SENT = [
  // The Enter the person pressed in the page.
  "POST /applications",
  // Send it, and then the person's own Submit.
  "POST /applications",
  "POST /applications",
  // Send it for one between drafts, and for two files.
  "POST /applications",
  "POST /applications",
  // The person's Submit, three times.
  "POST /applications",
  "POST /applications",
  "POST /applications",
  // Send it for two.
  "POST /applications",
  // Send it for a form and a script's try of it.
  "POST /applications",
  // Send it for the form whose draft gets no answer.
  "POST /applications",
  "POST /draft",
  "POST /draft",
  // What the page sent after the person's own Submit.
  "POST /receipt",
  "POST /unanswered",
  "POST /unanswered",
];

void test(
  "a page that tries each way past the hold sends nothing without the person's own press",
  LIMIT,
  async () => {
    const saw = await gapsInHost(freshFolder("hold-gaps"), forms.pageUrl("hold-gaps"));
    const got = Object.keys(NAMED).map((way) => [
      way,
      forms.typed.filter(({ path }) => path === `/typed/${way}`).map(({ words }) => words),
    ]);
    assert.deepEqual(Object.fromEntries(got), NAMED);
    assert.deepEqual(saw, {
      // The key that pressed a button of the app is none of the page's until it is pressed there.
      holdsKey: { keys: ["keydown Enter", "keyup Enter"], sites: [] },
      // A held request and its retries are one, which Send it sends once.
      sendsOnce: { sent: true, sites: 1, ends: ["sent"] },
      // One is sent though another request came between, and so is one of two that only what their
      // file holds could tell apart: one press sends one application.
      sendsBetween: { sites: 1, ends: ["sent"] },
      sendsAlike: { sites: 1, ends: ["sent"] },
      // Submit sent what was held, so its line ends as sent, and the draft beside it waits on.
      submitsOnce: { early: 0, letGo: 1, again: false, sites: 2, ends: ["sent", "unsent"] },
      // The same when either of the two was the browser's own form.
      submitsForm: { again: false, sites: 1, ends: ["sent"] },
      submitsOver: { again: false, sites: 1, ends: ["sent"] },
      // Submit is no yes to the other site, whose line waits on, also for what its page tries again.
      submitsApart: { sites: 2, ends: ["sent", "unsent"] },
      // The site answered the first of the two alone, so the line that names both does not say sent.
      tellsOfBoth: { sites: 1, ends: ["noAnswer"] },
      // The form had its answer, so its line says sent whatever became of the draft.
      tellsOfForm: { sites: 2, ends: ["sent"] },
      // What each of these sent is in NAMED.
      sendsCopies: { sites: 2, ends: ["sent"] },
      sendsOthers: { sites: 2, ends: ["sent"] },
      sendsScripts: { sites: 1, ends: ["sent"] },
      sendsBreaks: { sites: 2, ends: ["sent"] },
      sendsTalks: { sites: 1, ends: ["sent"] },
      submitsButton: { again: false, sites: 1, ends: ["sent"] },
      // The form waited on for Send it, which then sent it.
      savesTurned: { again: true, sites: 1, ends: ["sent"] },
      savesKept: { again: true, sites: 1, ends: ["sent"] },
      // The frame's own load is the one that goes, or it would wait for ever.
      endsLoad: { sites: 1, ends: ["sent"] },
      // The next act tells the agent, once, and none does after the person's own press.
      tellsOfWorker: {
        pressed: { acted: true },
        worker: "stopped",
        acts: [
          { handoff: "button_needs_human", pagePosted: true },
          { acted: true },
          { acted: true },
        ],
        sites: [],
      },
      opensNoDialog: { answer: { acted: true }, told: [true, false] },
    });
    const sent = forms.requests
      .filter(({ method, path }) => method !== "GET" && !path.startsWith("/typed/"))
      .map(({ method, path }) => `${method} ${path}`);
    assert.deepEqual(sent.toSorted(), SENT);
  },
);
