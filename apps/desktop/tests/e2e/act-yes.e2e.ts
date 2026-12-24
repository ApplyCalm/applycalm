// An act that waits for the person's yes, on a real Chromium tab (ARCHITECTURE §4.4): it stops after
// every check of the guard and before it changes the page, and tells what it would act on.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { yesFramesInHost, yesInHost, yesPageInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const WAITS = { refused: "waits_for_yes" };

void test(
  "an act stops for the person's yes once the guard allows it, and leaves the page as it was",
  LIMIT,
  async () => {
    const seen = await yesInHost(freshFolder("act-yes"), forms.pageUrl("greenhouse"));
    assert.deepEqual(seen, {
      looks: [
        "First name *",
        "Are you legally authorised to work in the country where you would work? *",
        "Resume/CV *",
        "Phone",
      ].map((name) => ({ answer: WAITS, names: [name] })),
      untouched: "||||0|0||||",
      // What the guard refuses never comes to the person's yes, and a scroll needs none.
      submit: { answer: { handoff: "button_needs_human" }, seen: [] },
      scrolled: { answer: { acted: true }, seen: [] },
      yes: { acted: true },
      no: { refused: "not_allowed" },
      filled: "Mira||||0|0||||",
      // The same field reads the same whatever it holds. One of another type or in another group
      // does not, and one with another name is no longer the element the agent named.
      value: { answer: WAITS, same: true },
      retyped: { answer: WAITS, same: false },
      renamed: { answer: { refused: "unknown_element" }, same: false },
      regrouped: { answer: WAITS, same: false },
      replaced: { answer: { refused: "unknown_element" }, same: false },
    });
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  },
);

void test(
  "the person is asked about what the page shows as they are asked, and about what the act does",
  LIMIT,
  async () => {
    const seen = await yesPageInHost(freshFolder("act-yes-page"), forms.pageUrl("asked-steps"));
    assert.deepEqual(seen, {
      // The agent names an option by its value, and the person reads the words they will see chosen.
      byValue: [{ label: "0", value: "1", place: 1 }],
      // An act that cannot be done asks nothing.
      noOption: { answer: { refused: "no_such_option" }, seen: [] },
      account: { answer: { refused: "bank_number" }, seen: [] },
      standing: { answer: { refused: "drawn_list" }, seen: [] },
      quiet: { answer: { acted: true }, value: "Mira" },
      // Two options of one value are told apart by their words and their place.
      alike: 1,
      // A drawn list's options are known once it opens, so the words asked about must be its own.
      drawn: {
        answers: [{ refused: "no_such_option", options: ["0", "1"], more: false }, { acted: true }],
        values: ["", "1"],
      },
      beside: [
        { answer: WAITS, beside: ["Work email"] },
        { answer: WAITS, beside: ["Referee email"] },
      ],
      moved: [
        [{ label: "Morning", value: "early", place: 1 }],
        [{ label: "Evening", value: "Morning", place: 2 }],
      ],
    });
  },
);

void test(
  "a frame that loads another page takes only its own fields from what the agent read",
  LIMIT,
  async () => {
    const seen = await yesFramesInHost(
      freshFolder("act-yes-frames"),
      forms.pageUrl("asked-frames"),
    );
    const both = { looks: [WAITS, WAITS], typed: [{ acted: true }, { acted: true }] };
    const gone = { refused: "unknown_element" };
    assert.deepEqual(seen, {
      own: both,
      framed: both,
      filled: "Mira|Mira|Mira|Mira",
      // The frame's new document has a field of the same name, which the agent has not read.
      beside: WAITS,
      reloaded: [gone, gone],
      left: "Mira|Mira||",
    });
  },
);
