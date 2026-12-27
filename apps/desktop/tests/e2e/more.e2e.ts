// The one press of a turn that looks for jobs, on a real Chromium tab: a control that shows more of
// the list, and nothing else, as the owner chose on 2026-12-27 (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { moreInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const PERSONS = { handoff: "button_needs_human" };
const POSTED = { ...PERSONS, pagePosted: true };
const OFF_SITE = { handoff: "site_not_confirmed" };
const ONLY = { refused: "only_shows_more" };
const ENOUGH = { refused: "enough_shown" };

const all = (names: readonly string[], answer: unknown) =>
  Object.fromEntries(names.map((name) => [name, answer]));

const REFUSED = {
  others: all(
    [
      "Apply",
      "Easy Apply",
      "Save",
      "Follow",
      "Connect",
      "Message",
      "حفظ",
      "Bewerben",
      "Next",
      "7",
      "Read about us",
    ],
    ONLY,
  ),
  tricks: {
    // In a form that sends, by a script's button, its own submit and one in a shadow root.
    "See more jobs": PERSONS,
    "More jobs": PERSONS,
    "Load next page": PERSONS,
    // In a dialog, and in a frame of one.
    "Load more jobs": ONLY,
    "Show next page": ONLY,
    // One that shows Easy Apply, one a person can't see over Apply, and one drawn as Apply.
    "Load more results": ONLY,
    "Show more results": ONLY,
    "Show more openings": ONLY,
    // Inside a link, switched off, a link that only a script follows, and one to another site.
    "More results": PERSONS,
    "Load more openings": { refused: "nothing_more" },
    "View next page": PERSONS,
    "Next results": ONLY,
  },
  // Something with no words lies over it, so no press would reach it.
  covered: true,
  acts: [ONLY, ONLY, ONLY, ONLY, { refused: "unknown_element" }],
  elsewhere: OFF_SITE,
};

void test(
  "a turn that looks for jobs shows more of the list, and takes no other act on its page",
  LIMIT,
  async () => {
    const page = forms.pageUrl("job-list");
    const seen = await moreInHost(freshFolder("more"), page);
    assert.deepEqual(seen, {
      shows: {
        answers: all(["Load more", "Show more jobs", "المزيد من الوظائف", "4"], ACTED),
        jobs: 5,
        pressed: ["loads", "untyped", "built", "numbered"],
      },
      refuses: REFUSED,
      refusedPressed: [],
      ends: {
        answers: [ACTED, ACTED, ENOUGH],
        taken: { refused: "persons_tab" },
        over: "The turn has ended.",
        pressed: ["loads", "loads"],
      },
      sends: {
        said: [
          { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
          { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
        ],
        pressed: [],
      },
      opens: [
        [ACTED, "/job-list?page=2"],
        [ACTED, "/job-list?page=3"],
        [OFF_SITE, "/account"],
      ],
      leaves: { left: OFF_SITE, live: PERSONS },
    });
    const sent = forms.requests.filter(({ method }) => method !== "GET");
    assert.deepEqual(sent, []);
  },
);
