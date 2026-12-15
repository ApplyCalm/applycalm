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
const DONE = "I filled your notes, phone and town. Please fill the rest, then Hand back.";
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
    handoff("sensitive_field", DONE),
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
  "the agent puts nothing in a field named through a label's own ids, ids inside a label or split at a no-break space, a slot, a group or a label that owns by id, a label's generated text, a table's summary, a figure's caption, a list's group, an output's label, a list inside a label, a title or ids past what the guard reads, or an image's alt past 900 characters, or a list, a field or a text box inside a label that has an aria-label of its own, each holding a byte order mark, it fills a note, a phone whose digits stand on their own line and a town whose value held a soft hyphen, and the read shows no tick on a radio the pointer cannot reach under a group whose name holds a byte order mark",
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
      ]);
      // The owner chose on 2026-12-15 that the read shows no choice of a field without a ref.
      const tree = Schema.decodeUnknownSync(Read)(heard(app.userData, "ac_browser_snapshot")[0])
        .structuredContent.tree;
      assert.match(tree, /group "Ba nk" \[ref=e\d+\]:\n.*\n\s*- radio "Chase"$/m);
      assert.doesNotMatch(tree, /radio "Chase".*\[checked\]/);
      const tab = tabPage(app, FORM);
      const values = await tab.evaluate(() =>
        Array.from({ length: 22 }, (_, at) => `f${at}`).map(
          (name) =>
            document.querySelector<HTMLInputElement>(`[name=${name}]`)?.value ??
            document
              .querySelector("div")
              ?.shadowRoot?.querySelector<HTMLInputElement>(`[name=${name}]`)?.value,
        ),
      );
      const filled = ["Typed", ...none(13), "0123", ...none(6), "Leeds"];
      assert.deepEqual(values, filled);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
