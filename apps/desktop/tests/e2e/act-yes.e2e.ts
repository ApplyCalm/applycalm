// An act that waits for the person's yes, on a real Chromium tab (ARCHITECTURE §4.4): it stops after
// every check of the guard and before it changes the page, and tells what it would act on.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { yesInHost } from "./tab-host-run.ts";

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
