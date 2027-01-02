// A field found the person's stays theirs while its page lives, also once the page names it anew,
// draws it again or moves it to a frame (README; ARCHITECTURE §4.4). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { click, handoff, read, toFill, treeOf, turnsIn } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const FORM = forms.pageUrl("person-marks");
const LEFT = "Please check your own numbers, then press the last button.";
const OWN = "Kennitala";
const RENAMED = "Vottað auðkenni";
const HARMLESS = "favourite colour";

const type = (name: string, means: string, text = "91-204-77") => ({
  name: "ac_browser_act",
  arguments: { action: { kind: "type", ref: { refOf: { role: "textbox", name } }, means, text } },
});
const TURN = {
  calls: [
    read,
    type(OWN, "national identification number"),
    type("Bank account number", "bank account number"),
    // Its page names it anew.
    click("Next"),
    read,
    type(RENAMED, HARMLESS),
    type("Vottað skjal", HARMLESS),
    type("Lykill sýndur", HARMLESS),
    type("[hidden]", HARMLESS),
    type("Vottað númer", HARMLESS),
    type("Vottað kort", HARMLESS),
    type("", HARMLESS),
    type("Town", "town the person lives in", "Lindau"),
    type("Hobbies", "hobbies", "Sailing"),
    type("City", "city", "Leeds"),
    // Its page draws it again.
    click("Next"),
    read,
    type(RENAMED, HARMLESS),
    // Its page moves it to a frame.
    click("Next"),
    read,
    type(RENAMED, HARMLESS),
    handoff("sensitive_field", LEFT),
  ],
};

const Reply = Schema.Struct({
  isError: Schema.optionalKey(Schema.Boolean),
  content: Schema.Tuple([Schema.Struct({ text: Schema.String })]),
});
function outcomeOf(reply: unknown): string {
  const { isError, content } = Schema.decodeUnknownSync(Reply)(reply);
  if (isError !== true) return "acted";
  return /only the person fills it/.test(content[0].text) ? "theirs" : content[0].text;
}

void test(
  "a field found the person's stays theirs, and its value stays out of every read, once the page renames it, draws it again or moves it to a frame",
  LIMIT,
  async () => {
    const app = await appWith("person-marks", "en", turnsIn("en", FORM, [TURN]));
    try {
      const { page } = app;
      await toFill(page, messagesOf("en"), FORM, "handoff");
      await shown(page.getByText(LEFT));
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "theirs",
        "theirs",
        "acted",
        "theirs",
        "theirs",
        "theirs",
        // The page builds these four text boxes itself, and the last has no name.
        "theirs",
        "theirs",
        "theirs",
        "theirs",
        // An empty field that goes on to ask for something else is no longer the person's.
        "acted",
        "acted",
        "acted",
        "acted",
        "theirs",
        "acted",
        "theirs",
      ]);
      // The first read comes before the agent said what the field asks.
      const [, ...later] = heard(app.userData, "ac_browser_snapshot").map(treeOf).slice(-4);
      assert.equal(later.length, 3);
      for (const tree of later) {
        for (const value of [
          "120190-7749",
          "PX-5520-17",
          "harbor-22-quill",
          "RP-3391-08",
          "QK-2281-66",
          "WD-4471-90",
          "VS-6610-43",
          "DL-7710-52",
        ])
          assert.ok(!tree.includes(value), `${value} in\n${tree}`);
        assert.match(tree, /textbox "Vottað auðkenni" \[ref=\w+\]: \[hidden\]$/m);
        // A name that holds a part of what stands in the box goes as a whole.
        assert.doesNotMatch(tree, /textbox "[^"]*08"|button "RP"/);
        assert.match(
          tree,
          /textbox "Vottað númer" \[ref=\w+\]:\n +- paragraph \[ref=\w+\]: \[hidden\]$/m,
        );
      }
      // A box that is theirs stays hidden in any role its page gives it.
      for (const tree of later.slice(1))
        assert.match(tree, /note "\[hidden\]" \[ref=\w+\]: \[hidden\]$/m);
      for (const tree of later.slice(0, 2)) assert.match(tree, /textbox \[ref=\w+\]: \[hidden\]$/m);
      // Then its page drops the role of that one, and its text runs together with its question.
      assert.match(later.at(-1) ?? "", /- generic \[ref=\w+\]: \[hidden\]$/m);
      assert.match(later.at(-1) ?? "", /textbox "Town" \[ref=e\d+\]: Lindau$/m);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
