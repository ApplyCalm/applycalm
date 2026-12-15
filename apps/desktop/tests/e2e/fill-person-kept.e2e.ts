// What the person puts in a field only they fill stays out of the agent's reads after the page
// changes that field, and on a page served as XHTML (README; ARCHITECTURE §4.4). The other reads
// of such fields are tested in fill-person-fields.e2e.ts. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { browserBar, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const READY = "Every field is filled. Read the form, then press Send.";
const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const treeOf = (reply: unknown) => Schema.decodeUnknownSync(Read)(reply).structuredContent.tree;

const KEYS = forms.pageUrl("person-values-kept");
const KEY = "birch-417";
const WORD = "harbor-22-quill";
const SPARE = "elm-93-sorrel";
const FILL_KEYS =
  "I filled your city. Please fill your key, your password and your bank account, then Hand back.";
const LOCK = "Please lock your key and clear your password, then Hand back.";

void test(
  "a password field the page turns into a button after the person filled it stays hidden, a field the person clears reads empty, and a real choice with an empty value is the person's",
  LIMIT,
  async () => {
    const turns = [
      { calls: [read, type("City", "Leeds"), handoff("sensitive_field", FILL_KEYS)] },
      { calls: [read, handoff("sensitive_field", LOCK)] },
      { calls: [read, handoff("ready_to_submit", READY)] },
    ];
    const app = await appWith("fill-person-kept", "en", turnsIn("en", KEYS, turns));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, KEYS, "handoff");
      await shown(page.getByText(FILL_KEYS));
      const tab = tabPage(app, KEYS);
      const handBack = browserBar(page).getByRole("button", { name: say("browser.handBack") });
      await tab.locator("[name=key]").fill(KEY);
      await tab.locator("#word").fill(WORD);
      await tab.locator("[name=bank]").selectOption({ label: "No bank account" });
      await handBack.click();
      await shown(page.getByText(LOCK), { timeout: STEP_MS });
      await tab.getByRole("button", { name: "Lock key" }).click();
      assert.equal(await tab.locator("[name=key]").getAttribute("type"), "button");
      await tab.locator("#word").fill("");
      await handBack.click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      const [filled, locked] = heard(app.userData, "ac_browser_snapshot").map(treeOf).slice(-2);
      assert.ok(filled !== undefined && locked !== undefined);
      for (const tree of [filled, locked])
        for (const value of [KEY, WORD, SPARE])
          assert.ok(!tree.includes(value), `${value} in\n${tree}`);
      // A password field the page made a button before the first read still hides its value.
      assert.match(filled, /group "Spare key" \[ref=e\d+\]: \[hidden\]$/m);
      // Another list's word for no choice, which the page puts in the form's place, frees nothing.
      assert.match(filled, /listbox "Savings account \[hidden\]" \[ref=e\d+\]:$/m);
      assert.match(filled, /textbox "Password"(?: \[active\])? \[ref=e\d+\]: \[hidden\]$/m);
      // The bank's list holds a real choice whose value is empty, as its prompt's is.
      assert.match(filled, /combobox "Bank account \[hidden\]" \[ref=e\d+\]:$/m);
      // The person cleared the password, so it reads empty.
      assert.match(locked, /textbox "Password"(?: \[active\])? \[ref=e\d+\]$/m);
      assert.match(locked, /textbox "City" \[ref=e\d+\]: Leeds$/m);
    } finally {
      await app.close();
    }
  },
);

const CODES = forms.pageUrl("person-values-xml");
const CODE = "maple-204";
const PIN = "copper-58-willow";
const FILL_CODES =
  "I filled your city. Please fill your code word and your password, then Hand back.";

void test(
  "on a page served as XHTML, a password field read as a group or named by its value stays out of the agent's read",
  LIMIT,
  async () => {
    const turns = [
      { calls: [read, type("City", "Leeds"), handoff("sensitive_field", FILL_CODES)] },
      { calls: [read, handoff("ready_to_submit", READY)] },
    ];
    const app = await appWith("fill-person-xml", "en", turnsIn("en", CODES, turns));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, CODES, "handoff");
      await shown(page.getByText(FILL_CODES));
      const tab = tabPage(app, CODES);
      assert.equal(await tab.evaluate(() => document.contentType), "application/xhtml+xml");
      await tab.locator("[name=code]").fill(CODE);
      await tab.locator("[name=pin]").fill(PIN);
      await browserBar(page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      const tree = treeOf(heard(app.userData, "ac_browser_snapshot").at(-1));
      assert.match(tree, /textbox "City" \[ref=e\d+\]: Leeds$/m);
      for (const value of [CODE, PIN]) assert.ok(!tree.includes(value), `${value} in\n${tree}`);
      assert.match(tree, /group "Code word" \[ref=e\d+\]: \[hidden\]$/m);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
