// Ways a form could leave without the person's own press that the hold once missed, on a real
// Chromium tab with no playbook (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { gapsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "a page that tries each way past the hold sends nothing without the person's own press",
  LIMIT,
  async () => {
    assert.deepEqual(await gapsInHost(freshFolder("hold-gaps"), forms.pageUrl("hold-gaps")), {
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
      .filter(({ method }) => method !== "GET")
      .map(({ method, path }) => `${method} ${path}`);
    assert.deepEqual(sent.toSorted(), [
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
    ]);
  },
);
