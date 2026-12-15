// A field whose words hold an odd character is the person's wherever the page wrote those words,
// in every place a read names a field by, and the agent fills a field whose words hold none
// (Question 74; ARCHITECTURE §4.4). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("odd-sources");
const DONE =
  "I filled your notes, phone, town, second lane and term. Please fill the rest, then Hand back.";
// Fields the agent left empty.
const none = (length: number): string[] => Array.from({ length }, () => "");
const REFUSAL =
  "ApplyCalm puts nothing in a field for a government ID, a date of birth, bank details or a password: only the person fills it. Go on with the other fields. When questions are still to ask, ask them all and end your turn. When none is, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";
// The names the read gives, where it turned each byte order mark into a space.
const THEIRS = [
  "Ci ty",
  "Ro ad",
  "Ar ea",
  "Pl ace",
  "Lane",
  "LapRu n",
  "Ki te",
  "Po nd",
  "Cell",
  "Pic",
  "Ou t",
  "Code +4 4",
];
// The names the read gives fields whose label holds a list, a field and a text box, each with an
// aria-label of its own, which the read passes over for what they hold.
const INSIDE = ["Dial +3 3", "Unit A B", "Room R 1"];
const PHONE = "Phone ٠١٢";
const TURN = {
  calls: [
    read,
    type("Notes", "Typed"),
    ...THEIRS.map((name) => type(name, "Typed")),
    choose("Shift", "Two"),
    type(PHONE, "0123"),
    type("Memo", "Typed"),
    type("Tag", "Typed"),
    type("", "Typed"),
    ...INSIDE.map((name) => type(name, "Typed")),
    type("Town", "Leeds"),
    type("Lane two", "Typed"),
    choose("Term", "Autumn"),
    handoff("sensitive_field", DONE),
  ],
};

const LISTED = "I left those fields to you. Please fill them, then Hand back.";
// The names the read gives fields named through a slider's value text, its role in capitals or
// not, a button whose role names a text box second, an input of a text box's role that is a tick
// box, a text box holding a style, a data list, a summary and a drawing's title, each holding a
// byte order mark, and a slot of a text box's role whose own text holds a zero-width space while a
// plain node fills it.
const EMBEDDED = [
  "Score Lo w",
  "Level Hi gh",
  "Rou te",
  "Ga te",
  "Nick name",
  "Han dle",
  "Enter",
  "Spot",
  "Key",
  "Ward",
];
const LISTS_TURN = {
  calls: [
    read,
    ...EMBEDDED.map((name) => type(name, "Typed")),
    choose("Rota", "Early"),
    handoff("sensitive_field", LISTED),
  ],
};

const Refusal = Schema.fromJsonString(Schema.Struct({ message: Schema.String }));
const Acted = Schema.Struct({ structuredContent: Schema.Struct({ acted: Schema.Literal(true) }) });
const Replied = Schema.Struct({ content: Schema.Tuple([Schema.Struct({ text: Schema.String })]) });
/** "acted" for an act the tab took, the refusal's words, or else the words of the reply. */
const outcomeOf = (reply: unknown) => {
  if (Schema.is(Acted)(reply)) return "acted";
  const { text } = Schema.decodeUnknownSync(Replied)(reply).content[0];
  // An error the tool did not foresee answers in words of its own, not a refusal's JSON.
  return text.startsWith("{") ? Schema.decodeUnknownSync(Refusal)(text).message : text;
};
const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });

void test(
  "the agent puts nothing in a field named through a label's own ids, ids inside a label or split at a no-break space, a slot, a group or a label that owns by id, a label's generated text, a table's summary, a figure's caption, a list's group, an output's label, a list inside a label, a title or ids past what the guard reads, or an image's alt past 900 characters, or a list, a field or a text box inside a label that has an aria-label of its own, each holding a byte order mark, it fills a note, a phone whose digits stand on their own line, a town whose value held a soft hyphen, a field in a shadow root that shares the id a group owns and a list whose options' values hold a word joiner, and the read shows no tick on a radio the pointer cannot reach under a group whose name holds a byte order mark",
  LIMIT,
  async () => {
    const app = await appWith("fill-odd-sources", "en", turnsIn("en", FORM, [TURN]));
    try {
      const { page } = app;
      await toFill(page, messagesOf("en"), FORM, "handoff");
      await shown(page.getByText(DONE));
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "acted",
        ...THEIRS.map(() => REFUSAL),
        REFUSAL,
        "acted",
        REFUSAL,
        REFUSAL,
        REFUSAL,
        ...INSIDE.map(() => REFUSAL),
        "acted",
        "acted",
        "acted",
      ]);
      // The owner chose on 2026-12-15 that the read shows no choice of a field without a ref.
      const tree = Schema.decodeUnknownSync(Read)(heard(app.userData, "ac_browser_snapshot")[0])
        .structuredContent.tree;
      assert.match(tree, /group "Ba nk" \[ref=e\d+\]:\n.*\n\s*- radio "Chase"$/m);
      assert.doesNotMatch(tree, /radio "Chase".*\[checked\]/);
      const tab = tabPage(app, FORM);
      const values = await tab.evaluate(() =>
        [...Array.from({ length: 22 }, (_, at) => `f${at}`), "f23", "f24"].map((name) =>
          [document, ...Array.from(document.querySelectorAll("div"), (div) => div.shadowRoot)]
            .map((root) => root?.querySelector<HTMLInputElement>(`[name=${name}]`)?.value)
            .find((value) => value !== undefined),
        ),
      );
      const autumn = `a${String.fromCharCode(0x2060)}2`;
      const filled = ["Typed", ...none(13), "0123", ...none(6), "Leeds", "Typed", autumn];
      assert.deepEqual(values, filled);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the read shows no choice of a list the page draws whose group, option, or option under a plain group or an element with an aria-label holds a byte order mark, nor whether a radio inside a drawn list under such a group or a box the pointer cannot reach inside a drawn text box is ticked, nor that text box's text, nor the choice of a list in a shadow root that owns such a group in the document, and shows the choice of a drawn list whose words are plain or whose options, one Latin and one an Arabic digit, stand side by side, and the agent chooses nothing in a list whose group has an aria-label and whose other option holds one, and puts nothing in a field named through a slider's value text, its role in capitals or not, a button whose role names a text box second, an input of a text box's role that is a tick box, a text box holding a style, a data list, a summary, a drawing's title or a button input that owns it, each holding one, or a slot of a text box's role whose own text holds a zero-width space",
  LIMIT,
  async () => {
    const app = await appWith("fill-odd-sources-lists", "en", turnsIn("en", FORM, [LISTS_TURN]));
    try {
      const { page } = app;
      await toFill(page, messagesOf("en"), FORM, "handoff");
      await shown(page.getByText(LISTED));
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        ...EMBEDDED.map(() => REFUSAL),
        REFUSAL,
      ]);
      // A list the page draws holds the choices of its options and of their groups (Question 74).
      const tree = Schema.decodeUnknownSync(Read)(heard(app.userData, "ac_browser_snapshot")[0])
        .structuredContent.tree;
      for (const option of ["Monthly", "Pass port number", "Wee kly", "Daily", "Standard"])
        assert.doesNotMatch(tree, new RegExp(`option "${option}" \\[selected\\]`));
      assert.doesNotMatch(tree, /radio "Savings".*\[checked\]/);
      // A box inside a text box is a field of its own, so with no ref its tick is hidden (Question 90).
      assert.match(tree, /textbox "Extras" \[ref=e\d+\]:\n.*\n\s*- checkbox "Sav ings"$/m);
      // A text box around a box of the person's is theirs too, as its text may tell the box.
      assert.doesNotMatch(tree, /Ref 2468/);
      assert.match(tree, /option "Blue" \[selected\]/);
      // Options side by side are each named apart, so a Latin word and an Arabic digit meet in none.
      assert.match(tree, /option "Teal" \[selected\]/);
    } finally {
      await app.close();
    }
  },
);

const STYLE_FORM = forms.pageUrl("odd-style");
const STYLE_TURN = {
  calls: [read, type("Note", "Typed"), handoff("sensitive_field", LISTED)],
};

void test(
  "the agent puts nothing in a field on a page whose script hides the method the guard reads a style sheet's words with",
  LIMIT,
  async () => {
    const app = await appWith("fill-odd-style", "en", turnsIn("en", STYLE_FORM, [STYLE_TURN]));
    try {
      const { page } = app;
      await toFill(page, messagesOf("en"), STYLE_FORM, "handoff");
      await shown(page.getByText(LISTED));
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [REFUSAL]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
