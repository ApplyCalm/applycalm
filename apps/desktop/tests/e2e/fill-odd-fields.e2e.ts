// A field whose words hold an odd character is the person's, whatever the words say: the agent puts nothing in it, and what the person puts in it stays out of the agent's
// reads (Question 74; ARCHITECTURE §4.4). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { browserBar, choose, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("odd-fields");
// The names the read gives, with the characters the page writes: a word joiner, an Arabic digit
// and a mark of direction. The read drops the note's zero-width space from its name.
const START = "Start\u2060date";
const IBAN = "IB\u0661AN";
const CITY = "City\u200F";
const FILL_YOURS = "I filled your first name. Please fill the rest, then Hand back.";
const READY = "Every field is filled. Read the form, then press Send.";
const REFUSAL =
  "ApplyCalm puts nothing in a field for a government ID, a date of birth, bank details or a password: only the person fills it. Go on with the other fields. When questions are still to ask, ask them all and end your turn. When none is, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";
/** Ticks the box the latest read names `name`. */
const tick = (name: string) => ({
  name: "ac_browser_act",
  arguments: {
    action: { kind: "check", ref: { refOf: { role: "checkbox", name } }, checked: true },
  },
});
const TURNS = [
  {
    calls: [
      read,
      type("First name", "Rana"),
      type(START, "June"),
      type(IBAN, "ZZ00TEST"),
      // The read gives the start time's and the start day's byte order marks, and the notice
      // list's option's, as a space, and the long label no name.
      type("Start time", "Nine"),
      type("Start day", "Monday"),
      choose("Notice", "Two weeks"),
      type("", "More"),
      tick("One month"),
      tick("Mornings"),
      type("Anything else", "Nothing"),
      type(CITY, "Leeds"),
      handoff("sensitive_field", FILL_YOURS),
    ],
  },
  { calls: [read, handoff("ready_to_submit", READY)] },
];

const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const Acted = Schema.Struct({ structuredContent: Schema.Struct({ acted: Schema.Literal(true) }) });
/** "acted" for an act the tab took, else the refusal's words. */
const outcomeOf = (reply: unknown) =>
  Schema.is(Acted)(reply)
    ? "acted"
    : Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;
const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const treeOf = (reply: unknown) => Schema.decodeUnknownSync(Read)(reply).structuredContent.tree;

// What the person types, which the agent's reads never show.
const THEIR_START = "first of July";
const THEIR_IBAN = "ZZ77ORCHARD0001";
const THEIR_NOTE = "Made-up note 4417";
const THEIR_TIME = "half past eight";
const THEIR_MORE = "Made-up detail 9902";
const THEIR_DAY = "Made-up day 3318";
const THEIR_CITY = "Made-up town 5521";

void test(
  "the agent puts nothing in a field whose words hold a word joiner, an Arabic digit inside a Latin word, a group's zero-width non-joiner or a placeholder's zero-width space, nor in one whose label's byte order mark, in its own element or not, a word joiner past 900 characters, a group's zero-width space or an option's byte order mark the read loses, nor in a city whose label ends in a mark of direction, it fills a first name, and what the person then puts in those fields stays out of its read",
  LIMIT,
  async () => {
    const app = await appWith("fill-odd-fields", "en", turnsIn("en", FORM, TURNS));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM, "handoff");
      await shown(page.getByText(FILL_YOURS));
      const tab = tabPage(app, FORM);
      const values = await tab.evaluate(() => [
        ...["first", "start", "iban", "time", "day", "notice", "long", "note", "city"].map(
          (name) => document.querySelector<HTMLInputElement>(`[name=${name}]`)?.value,
        ),
        ...["month", "mornings"].map(
          (name) => document.querySelector<HTMLInputElement>(`[name=${name}]`)?.checked,
        ),
      ]);
      assert.deepEqual(values, ["Rana", "", "", "", "", "", "", "", "", false, false]);
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "acted",
        ...Array.from({ length: 10 }, () => REFUSAL),
      ]);
      await tab.locator("[name=start]").fill(THEIR_START);
      await tab.locator("[name=iban]").fill(THEIR_IBAN);
      await tab.locator("[name=note]").fill(THEIR_NOTE);
      await tab.locator("[name=time]").fill(THEIR_TIME);
      await tab.locator("[name=long]").fill(THEIR_MORE);
      await tab.locator("[name=day]").fill(THEIR_DAY);
      await tab.locator("[name=city]").fill(THEIR_CITY);
      await tab.locator("[name=notice]").selectOption("1");
      await tab.locator("[name=mornings]").check();
      await tab.locator("[name=month]").check();
      await browserBar(page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      const tree = treeOf(heard(app.userData, "ac_browser_snapshot").at(-1));
      const theirs = [THEIR_START, THEIR_IBAN, THEIR_NOTE, THEIR_TIME, THEIR_MORE, THEIR_DAY];
      for (const value of [...theirs, THEIR_CITY]) assert.ok(!tree.includes(value), value);
      assert.match(tree, /textbox "Start\u2060date" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(tree, /textbox "IB\u0661AN" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(tree, /textbox "City\u200F" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(tree, /textbox "First name" \[ref=e\d+\]: Rana$/m);
      assert.match(tree, /textbox "Start time" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(tree, /textbox \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(tree, /textbox "Start day" \[ref=e\d+\]: \[hidden\]$/m);
      // The option the person chose, whose byte order mark the read gives as a space.
      assert.match(tree, /combobox "Notice" \[ref=e\d+\]/);
      assert.doesNotMatch(tree, /\[selected\]/);
      assert.match(tree, /checkbox "Mornings".*\[ref=e\d+\]/);
      assert.doesNotMatch(tree, /checkbox "Mornings".*\[checked\]/);
      // The box the person ticked, under the group whose name holds the zero-width non-joiner.
      assert.match(tree, /checkbox "One month".*\[ref=e\d+\]/);
      assert.doesNotMatch(tree, /checkbox "One month".*\[checked\]/);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
