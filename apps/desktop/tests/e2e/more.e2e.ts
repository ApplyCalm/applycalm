// The one press of a turn that looks for jobs, on a real Chromium tab: a control that shows more of
// the list, and nothing else, as the owner chose on 2026-12-27 (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { moreInHost, moreTurnsInHost } from "./tab-host-run.ts";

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

/** What the site got that was more than a question. */
const written = () => forms.requests.filter(({ method }) => method !== "GET");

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
    // In a group its page switched off.
    "Load more positions": { refused: "nothing_more" },
    // One a person can hardly see over Apply, one over a long card, and one in an unseen frame.
    "Show more job results": ONLY,
    "Load more job results": ONLY,
    "Show more vacancies": ONLY,
    // One that unfolds a text, and one that unfolds a card.
    "Show more": ONLY,
    "See more": ONLY,
    // One around a picture named Apply, and one around a field that says it.
    "Mehr Jobs laden": ONLY,
    "Mehr Jobs anzeigen": ONLY,
    // One over an Apply in a shadow root, and one over an Apply in a frame.
    "Weitere Jobs laden": ONLY,
    "Weitere Jobs anzeigen": ONLY,
    // Strength counts through the frame, and so does a colour's own.
    "Mehr Stellen anzeigen": ONLY,
    "Weitere Stellen laden": ONLY,
    "Weitere Stellen anzeigen": ONLY,
    "Weitere Stellenangebote laden": PERSONS,
    // After the links of the site's own header.
    "Weitere anzeigen": ONLY,
    // After a list no one sees.
    "Se fler": ONLY,
    // After three cards that are links, two of which no one sees.
    "Ladda mer": ONLY,
  },
  // Something with no words lies over it, so no press would reach it.
  covered: { failed: "Timeout 5000ms exceeded." },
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
        answers: {
          ...all(
            [
              "Load more",
              "Show more jobs",
              "المزيد من الوظائف",
              "التالي",
              "Mehr laden",
              "Weitere laden",
              "Visa fler",
              "Visa mer",
              "Ladda fler",
              "Vis flere",
              "Vis mere",
            ],
            ACTED,
          ),
          // Its page opened a box, which ApplyCalm closed.
          "View more results": { ...ACTED, openedBox: true },
        },
        jobs: 7,
        pressed: [
          "loads",
          "untyped",
          "built",
          "alone",
          "parts",
          "board",
          "board",
          "board",
          "board",
          "board",
          "board",
          "board",
        ],
      },
      refuses: REFUSED,
      refusedPressed: [],
    });
    assert.deepEqual(written(), []);
  },
);

void test(
  "a turn that looks for jobs ends at its limit, moves no page of the person's and sends nothing",
  LIMIT,
  async () => {
    const page = forms.pageUrl("job-list");
    const seen = await moreTurnsInHost(freshFolder("more-turns"), page);
    assert.deepEqual(seen, {
      ends: {
        answers: [ACTED, ACTED, ENOUGH],
        taken: { refused: "persons_tab" },
        over: "The turn has ended.",
        pressed: ["loads", "loads"],
      },
      moves: {
        taken: [{ refused: "persons_tab" }, 0],
        other: [ONLY, 0],
        enough: [ENOUGH, 0],
        // One it lets through is shown first.
        pressed: [ACTED, true],
      },
      keeps: { before: true, answer: { refused: "persons_tab" }, after: true },
      // Both the page and the frame have to be on a site the person asked the agent to read.
      framed: [
        [OFF_SITE, []],
        [OFF_SITE, []],
        [ACTED, ["untyped"]],
      ],
      sends: {
        said: [
          { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
          { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
          // Over a socket, which waits as a request does.
          { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
        ],
        pressed: [],
      },
      opens: [
        // A number goes to any page.
        [ONLY, "/job-list"],
        [ACTED, "/job-list?page=5"],
        [ACTED, "/job-list?page=3"],
        [OFF_SITE, "/account"],
      ],
      leaves: { left: OFF_SITE, live: PERSONS },
      takes: { refused: "persons_tab" },
      hangs: { answer: POSTED, sites: [new URL(page).host], stays: "/job-list" },
      works: { link: [POSTED, "/job-list"], taken: { refused: "persons_tab" } },
    });
    assert.deepEqual([written(), forms.said], [[], []]);
  },
);
