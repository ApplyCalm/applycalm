// The buttons that go to a form's next step or add a part to it, on a real Chromium tab with no
// playbook: the engine presses them, and nothing the page then sends leaves without the person.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { stepsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const PERSONS = { handoff: "button_needs_human" };
const POSTED = { ...PERSONS, pagePosted: true };
const SITE = new URL(forms.pageUrl("steps")).host;
const OTHER = SITE.replace("127.0.0.1", "localhost");
// What a press makes others send: a tab, a worker, and the site the person let a request go to.
const BEYOND_THE_PAGE = {
  // A socket the page opens for the press waits as a request does, and Send it lets it open.
  talks: {
    dropped: { answer: POSTED, sites: [SITE] },
    stopped: ["press stopped"],
    answer: POSTED,
    sites: [SITE],
    before: [],
    sent: true,
    counts: true,
    after: ["press heard"],
    line: { ends: ["sent"], sending: false },
    later: PERSONS,
    // One the page opens by itself, with no press of the agent's before it, is its own.
    itself: ["itself heard"],
    // The line named the page's site alone, so the person's own press opens no other's.
    hosts: { answer: POSTED, asked: ["asked"], sites: [SITE], heard: [] },
    // The newest try of the first goes, and the older ones hear nothing.
    tries: {
      answer: POSTED,
      asked: ["asked"],
      sites: [SITE],
      heard: ["notes heard", "try 3 heard"],
    },
    unknown: { answer: POSTED, heard: ["unknown stopped"], ended: 1, sending: false },
    keepsOn: { answer: ACTED, heard: ["answer heard"], next: ACTED, soon: true, held: 0 },
    joins: { answer: PERSONS, joined: true, pressed: [] },
    late: { answer: PERSONS, pressed: [] },
  },
  // A window the page opened before is held with it, as the page's scripts reach it.
  reaches: {
    script: { answer: POSTED, sites: [SITE] },
    form: { answer: POSTED, sites: [SITE] },
    // The page wakes once what it waits for in the other window is dropped.
    waits: { answer: POSTED, sites: [SITE] },
    pressed: ["woke"],
  },
  // No tab can show what a worker sends, so it is stopped, and the agent hands the form over.
  works: { answer: POSTED, sites: [], pressed: ["stopped"], again: "stopped" },
  // A tab of the site that the page cannot reach still hears of the press.
  tells: { sends: { answer: POSTED, sites: [SITE] }, live: PERSONS },
  // A worker of another site is no part of the press.
  elsewhere: { answer: POSTED, sent: "sent" },
  // The person let go what goes to the site, so what the site moves elsewhere waits again, and so
  // does what the page sent to another site with it.
  moves: { answer: POSTED, sites: [SITE, OTHER] },
  spreads: { answer: POSTED, sites: [SITE, OTHER] },
};
// What Send it let go over a socket, and what the page said by itself. The dropped one never came.
const SAID = ["answer: ", "itself: ", "itself: ", "notes: ", "press: Mira Haddad", "try 3: "];
const REFUSED = {
  submit: PERSONS,
  google: PERSONS,
  file: PERSONS,
  link: PERSONS,
  reset: PERSONS,
  unconfirmed: { handoff: "site_not_confirmed" },
  // What a page says over a socket shows as no request, so no press there can be held.
  live: PERSONS,
  hosted: PERSONS,
  quiet: ACTED,
};

void test(
  "a step's button is pressed on any confirmed site, and what its page then sends waits for the person",
  LIMIT,
  async () => {
    const seen = await stepsInHost(freshFolder("steps"), forms.pageUrl("steps"));
    assert.deepEqual(seen, {
      goesOn: {
        next: ACTED,
        handled: ACTED,
        adds: ACTED,
        drawn: ACTED,
        // What counts visits is stopped, and asks nothing of the person.
        counts: ACTED,
        chooses: ACTED,
        untyped: ACTED,
        held: 0,
        pressed: ["next", "handled", "drawn", "uncounted", "chooses", "untyped"],
        added: 1,
        // No file dialog of this computer opens over the person's windows.
        intercepted: true,
      },
      // One line for the two requests of the press. Both go on Send it, and the page then goes on.
      saves: {
        answer: POSTED,
        sites: [SITE],
        before: [],
        sent: true,
        after: ["saved", "saved again"],
      },
      asks: { answer: POSTED, sites: [SITE] },
      retries: { answer: POSTED, sites: [SITE, SITE], holds: true },
      opens: { answer: POSTED, sites: [SITE] },
      // The page wakes unsent, and the person presses its button themselves.
      freezes: { answer: POSTED, sites: [SITE], pressed: ["woke"] },
      floods: { answer: POSTED, sites: [SITE], sent: true, after: ["flooded", "over"] },
      ...BEYOND_THE_PAGE,
      // The draft goes with the form the page sent after it, on the form's line.
      drafts: { answer: POSTED, sites: [SITE, SITE], sent: true },
      posts: { answer: POSTED, sites: [SITE], stays: true },
      carries: { answer: POSTED, sites: [SITE], stays: true },
      turned: { answer: POSTED, sites: [SITE], stays: true },
      refused: REFUSED,
      // The page saved to this address by itself before, and sent nothing to the other.
      answers: { saved: ACTED, held: 0, sends: POSTED, sites: [SITE] },
      // A stopped turn waits for no answer of the site.
      stops: { soon: true, held: 0 },
      // The person's own press sends at once, just after the agent's.
      person: { held: 0 },
      // The next act waits until the press can no longer be what sends.
      typed: { answer: ACTED, waited: true },
      // The same job's link, opened again, lets nothing go. Another job's starts anew.
      goesElsewhere: { held: true, again: true, anew: false },
    });
    assert.deepEqual(forms.said.toSorted(), SAID);
    const sent = forms.requests.filter(({ method }) => method !== "GET");
    const paths = sent
      .map(({ method, path }) => `${method} ${path}`)
      .filter((one) => !/\/(?:saves|parts|flood|silent)$/.test(one));
    // Those of Send it, the other site's worker's and the person's own. None came to /moved-off.
    assert.deepEqual(paths.toSorted(), [
      "POST /applications",
      "POST /applications",
      "POST /applications",
      "POST /applications",
      "POST /applications",
      "POST /applications",
      "POST /moves-off",
      "PUT /draft",
      "PUT /draft",
    ]);
    const asked = forms.requests.map(({ path }) => path);
    assert.equal(asked.includes("/links"), false);
    // One held and twenty with it. The rest of the thirty were stopped.
    assert.equal(sent.filter(({ path }) => path === "/flood").length, 21);
  },
);
