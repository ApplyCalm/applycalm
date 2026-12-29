// What a page sends once the agent chose in a list, on a real Chromium tab with no playbook: it
// waits for the person whatever kind of list it is, but for a save where the page saved by itself
// before, and a list still loads its options.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { picksInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const POSTED = { handoff: "button_needs_human", pagePosted: true };
const SITE = new URL(forms.pageUrl("picks")).host;
const HELD = { answer: POSTED, sites: [SITE] };
// The same, though the page does not show the answer.
const LOST = { answer: { ...POSTED, kept: false }, sites: [SITE] };

void test(
  "what a page sends after the agent's pick waits for the person, and its lists still load",
  LIMIT,
  async () => {
    assert.deepEqual(await picksInHost(freshFolder("picks"), forms.pageUrl("picks")), {
      loads: {
        quiet: ACTED,
        holds: true,
        answers: Array.from({ length: 5 }, () => ACTED),
        values: ["One month", "Harbour College", "Bees", "Early shift", "Hill Town", "3"],
        sites: [],
      },
      asksAgain: HELD,
      saves: { answer: ACTED, sites: [] },
      letGo: { answer: POSTED, sites: [SITE], sent: true },
      misses: {
        refused: "no_such_option",
        // The field holds this one already, and its list shows no other.
        options: ["Hill Town"],
        more: false,
      },
      native: HELD,
      asItChanges: HELD,
      // The page wakes unsent.
      freezes: HELD,
      pressed: ["woke"],
      // A form that carries its fields in its address, sent by the page's script.
      carries: HELD,
      // The same form around a list and a button that the page draws of parts.
      // The page waits to leave, so what the list shows can be read no more.
      carriesDrawn: LOST,
      carriesPressed: HELD,
      stays: true,
      // The draft goes with the form it was sent before.
      drafts: { answer: { ...POSTED, kept: false }, sent: true },
      // The page sent as the pointer reached the option, and as the list closed after the pick.
      points: HELD,
      closes: HELD,
      loses: LOST,
      // In the app the tab is the person's by then, so the option is not pressed.
      yields: { answer: { ...POSTED, kept: false }, sites: [SITE], value: "" },
      tabs: { opened: ACTED, ...HELD },
      // The key that opens other lists picked an option here.
      plots: LOST,
      // A key moves a slider as a pick does, and so does a number typed onto it.
      slides: HELD,
      slidesTo: HELD,
      // So does an arrow key on a number and on a radio button.
      counts: HELD,
      dates: HELD,
      chooses: HELD,
      // The page sent as the pointer came, and then switched the option off.
      refuses: LOST,
      breaks: LOST,
      // The person took the tab just before the field was given the focus, so it gets none.
      takes: [{ refused: "persons_tab" }, [], 0, { refused: "persons_tab" }, [], 0],
      // No tab can show what a worker sends, so it is stopped, and the agent hands the form over.
      works: { answer: POSTED, sites: [] },
    });
    const sent = forms.requests
      .filter(({ method }) => method !== "GET")
      .map(({ method, path }) => `${method} ${path}`);
    // The lists' own questions, what the page saved by itself, and the send the person let go.
    assert.deepEqual([...new Set(sent)].toSorted(), [
      "POST /applications",
      "POST /basket",
      "POST /saves",
      "POST /skills",
      "POST /suggest",
    ]);
    assert.equal(sent.filter((one) => one === "POST /applications").length, 2);
    assert.equal(
      forms.requests.some(({ path }) => path === "/links"),
      false,
    );
  },
);
