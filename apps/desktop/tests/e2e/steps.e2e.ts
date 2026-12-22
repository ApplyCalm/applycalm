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
// What a press makes others send: a tab, a worker, and the site the person let a request go to.
const BEYOND_THE_PAGE = {
  // A window the page opened before is held with it, as the page's scripts reach it.
  reaches: {
    script: { answer: POSTED, sites: [SITE] },
    form: { answer: POSTED, sites: [SITE] },
  },
  // No tab can show what a worker sends, so it is stopped, and the agent hands the form over.
  works: { answer: POSTED, sites: [], pressed: ["stopped"], again: "stopped" },
  // The person let go what goes to the site, so what the site moves elsewhere waits again.
  moves: { answer: POSTED, sites: [SITE, SITE.replace("127.0.0.1", "localhost")] },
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
        held: 0,
        pressed: ["next", "handled", "drawn", "uncounted", "chooses"],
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
      retries: { answer: POSTED, sites: [SITE, SITE] },
      opens: { answer: POSTED, sites: [SITE] },
      // The page wakes unsent, and the person presses its button themselves.
      freezes: { answer: POSTED, sites: [SITE], pressed: ["woke"] },
      floods: { answer: POSTED, sites: [SITE], sent: true, after: ["flooded", "over"] },
      ...BEYOND_THE_PAGE,
      posts: { answer: POSTED, sites: [SITE], stays: true },
      carries: { answer: POSTED, sites: [SITE], stays: true },
      refused: {
        submit: PERSONS,
        google: PERSONS,
        file: PERSONS,
        link: PERSONS,
        reset: PERSONS,
        unconfirmed: { handoff: "site_not_confirmed" },
        // What a page says over a socket shows as no request, so no press there can be held.
        live: PERSONS,
      },
      // The page saved to this address by itself before, and sent nothing to the other.
      answers: { saved: ACTED, held: 0, sends: POSTED, sites: [SITE] },
      // The person's own press sends at once, just after the agent's.
      person: { held: 0 },
      // The next act waits until the press can no longer be what sends.
      typed: { answer: ACTED, waited: true },
    });
    const sent = forms.requests.filter(({ method }) => method !== "GET");
    const paths = sent
      .map(({ method, path }) => `${method} ${path}`)
      .filter((one) => !/\/(?:saves|flood)$/.test(one));
    // The four of Send it, and the one of the person's own press. None came to /moved-off.
    assert.deepEqual(paths.toSorted(), [
      "POST /applications",
      "POST /applications",
      "POST /applications",
      "POST /moves-off",
      "PUT /draft",
    ]);
    assert.equal(
      forms.requests.some(({ path }) => path === "/links"),
      false,
    );
    // One held and twenty with it. The rest of the thirty were stopped.
    assert.equal(sent.filter(({ path }) => path === "/flood").length, 21);
  },
);
