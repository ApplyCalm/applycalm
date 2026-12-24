// A field found the person's stays theirs while its page lives, also once the page names it anew,
// draws it again or moves it to a frame (README; ARCHITECTURE §4.4). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { click, handoff, read, toFill, turnsIn } from "./fill-steps.ts";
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
    // Its page names it anew.
    click("Next"),
    read,
    type(RENAMED, HARMLESS),
    type("Vottað skjal", HARMLESS),
    type("Lykill sýndur", HARMLESS),
    type("Town", "town the person lives in", "Lindau"),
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

const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const treeOf = (reply: unknown) => Schema.decodeUnknownSync(Read)(reply).structuredContent.tree;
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
        "acted",
        "theirs",
        "theirs",
        "theirs",
        // An empty field that goes on to ask for something else is no longer the person's.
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
        for (const value of ["120190-7749", "PX-5520-17", "harbor-22-quill"])
          assert.ok(!tree.includes(value), `${value} in\n${tree}`);
        assert.match(tree, /textbox "Vottað auðkenni" \[ref=\w+\]: \[hidden\]$/m);
      }
      assert.match(later.at(-1) ?? "", /textbox "Town" \[ref=e\d+\]: Lindau$/m);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
