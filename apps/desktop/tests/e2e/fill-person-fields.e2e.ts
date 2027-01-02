// While it fills, the agent puts nothing in a field for a government ID, a date of birth, bank
// details or a password: only the person fills those (README; ARCHITECTURE §4.4). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import {
  browserBar,
  choose,
  handoff,
  press,
  read,
  tabPage,
  toFill,
  treeOf,
  turnsIn,
  type,
} from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { isShut } from "./unseen.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("person-fields");
const SECRET = "lantern91";
const PASSPORT = "K7731905";
const CARD = "4111 1111 1111 1111";
const LEFT = "Please fill your date of birth, your password, your passport number and your card.";
const UNFOCUSED =
  "Keys go only to a field the form holds itself, an input, a select list or a text area, while it holds the focus. A key on any other element, even one the read shows as a field or a choice, can pass to a field it does not show. Use type, select or check on it instead, or leave it.";
/** A key on the element the latest read names `name` with `role`, which is no field of the form. */
const arrowOn = (role: string, name: string) => ({
  name: "ac_browser_act",
  arguments: { action: { kind: "press", ref: { refOf: { role, name } }, key: "ArrowUp" } },
});
const REFUSAL =
  "ApplyCalm puts nothing in a field for a government ID, a date of birth, bank details or a password: only the person fills it. Go on with the other fields. When questions are still to ask, ask them all and end your turn. When none is, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";

const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const refusedWith = (reply: unknown) =>
  Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;
const Acted = Schema.Struct({ structuredContent: Schema.Struct({ acted: Schema.Literal(true) }) });
/** "acted" for an act the tab took, else the refusal's words. */
const outcomeOf = (reply: unknown) => (Schema.is(Acted)(reply) ? "acted" : refusedWith(reply));

const TURN = {
  calls: [
    read,
    type("First name", "Rana"),
    // Each Tab puts the focus in a field of the date of birth: the year, then a month in a shadow
    // root, a month in a frame and a month in a closed shadow root. The keys after it land on
    // what does not hold the focus: a line of text, the frame's body, the host and the frame.
    press("First name", "Tab"),
    arrowOn("paragraph", ""),
    arrowOn("group", "Frame"),
    choose("Day", "14"),
    type("Secret", SECRET),
    type("Number", PASSPORT),
    type("Card", CARD),
    press("Last name", "Tab"),
    arrowOn("group", "Extra"),
    press("City", "Tab"),
    arrowOn("iframe", ""),
    press("Zip", "Tab"),
    arrowOn("group", "Closed"),
    // Fields named by no label: their questions stand beside them.
    type("Type your response", "Support"),
    type("", PASSPORT),
    handoff("sensitive_field", LEFT),
  ],
};

/** Every file under `folder` but `except`, the deepest last. */
const filesUnder = (folder: string, except: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) return filesUnder(path, except);
    return entry.isFile() && path !== except ? [path] : [];
  });

/** The files of `app` that hold a value of the person's, but for the agent's own script. */
const keeping = ({ userData }: { readonly userData: string }, runs: boolean): string[] =>
  filesUnder(userData, fakeHarnessFile(userData))
    .filter((file) => !(runs && isShut(file)))
    .filter((file) => {
      const bytes = readFileSync(file);
      return [SECRET, PASSPORT, CARD].some((value) => bytes.includes(value));
    });

void test(
  "while it fills, the agent types a first name, and a date of birth, a password, a passport's number, one asked beside its field, a card's number and keys that would reach a field past a line of text, a frame's body, a shadow root or a frame are refused",
  LIMIT,
  async () => {
    const app = await appWith("fill-person-fields", "en", turnsIn("en", FORM, [TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM, "handoff");
      await shown(page.getByText(LEFT));
      const values = await tabPage(app, FORM).evaluate(() => [
        ...["first", "year", "day", "secret", "passport", "card", "team", "document"].map(
          (name) => document.querySelector<HTMLInputElement>(`[name=${name}]`)?.value,
        ),
        document.querySelector("#extra")?.shadowRoot?.querySelector("input")?.value,
        document.querySelector("iframe")?.contentDocument?.querySelector("input")?.value,
        document.querySelector<HTMLElement>("#closed")?.dataset["month"],
      ]);
      assert.deepEqual(values, ["Rana", "", "", "", "", "", "Support", "", "", "", undefined]);
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "acted",
        "acted",
        UNFOCUSED,
        UNFOCUSED,
        REFUSAL,
        REFUSAL,
        REFUSAL,
        REFUSAL,
        "acted",
        UNFOCUSED,
        "acted",
        UNFOCUSED,
        "acted",
        UNFOCUSED,
        "acted",
        REFUSAL,
      ]);
      // Nothing ApplyCalm keeps or sends holds them, also for a moment.
      assert.deepEqual(keeping(app, true), []);
    } finally {
      await app.close();
    }
    assert.deepEqual(keeping(app, false), []);
  },
);

const FILL_YOURS = "I filled your first name. Please fill the rest, then Hand back.";
const READY = "Every field is filled. Read the form, then press Send.";

void test(
  "what the person puts in a field only they fill stays out of the agent's next read, and the agent's own value shows",
  LIMIT,
  async () => {
    const turns = [
      { calls: [read, type("First name", "Rana"), handoff("sensitive_field", FILL_YOURS)] },
      { calls: [read, handoff("ready_to_submit", READY)] },
    ];
    const app = await appWith("fill-person-values", "en", turnsIn("en", FORM, turns));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM, "handoff");
      await shown(page.getByText(FILL_YOURS));
      const tab = tabPage(app, FORM);
      await tab.locator("[name=year]").fill("1990");
      await tab.locator("[name=day]").selectOption("14");
      await tab.locator("#secret").fill(SECRET);
      await tab.locator("#passport").fill(PASSPORT);
      // The month in the open shadow root and the month in the frame.
      await tab.locator("#extra [name=month]").fill("11");
      await tab.frameLocator("iframe").locator("[name=month]").fill("12");
      await tab.locator("[name=document]").fill(PASSPORT);
      await tab.locator("#card").fill(CARD);
      await browserBar(page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      const tree = treeOf(heard(app.userData, "ac_browser_snapshot").at(-1));
      for (const value of ["1990", SECRET, PASSPORT, CARD]) assert.ok(!tree.includes(value), value);
      assert.match(tree, /spinbutton "Year" \[ref=e\d+\]: \[hidden\]/);
      assert.match(tree, /option "14"$/m);
      assert.equal(
        tree.match(/spinbutton "Month" \[ref=(?:f\d+)?e\d+\]: \[hidden\]$/gm)?.length,
        2,
      );
      assert.doesNotMatch(tree, /spinbutton "Month" \[ref=(?:f\d+)?e\d+\]: (?!\[hidden\]$)/m);
      assert.match(tree, /textbox "Secret" \[ref=e\d+\]: \[hidden\]/);
      assert.match(tree, /textbox "Number" \[ref=e\d+\]: \[hidden\]/);
      assert.match(tree, /textbox \[ref=e\d+\]: \[hidden\]/);
      // The person typed in the card last, so it holds the focus.
      assert.match(tree, /textbox "Card" \[active\] \[ref=e\d+\]: \[hidden\]/);
      assert.match(tree, /textbox "First name" \[ref=e\d+\]: Rana/);
    } finally {
      await app.close();
    }
  },
);

const DOCUMENTS = forms.pageUrl("person-values");
const CODE = "maple-204";
const PIN = "copper-58-willow";
const FILL_DOCUMENTS =
  "I filled your city. Please fill your passport number, your code word, your secret, your bank and your password, then Hand back.";
const CHECK = "Please check your secret, then Hand back.";
/** Opens the link the latest read names `name`. */
const follow = (name: string) => ({
  name: "ac_browser_navigate",
  arguments: { target: { kind: "snapshot-link", ref: { refOf: { role: "link", name } } } },
});
/** The line the read `tree` gives the field named "Secret", with its ref. */
const secretIn = (tree: string) =>
  /textbox "Secret"(?: \[active\])? \[ref=(e\d+)\]: \[hidden\]$/m.exec(tree)?.[1];
/** The agent fills its own fields, waits for the person twice, then types in the shown secret. */
const DOCUMENT_TURNS = [
  {
    calls: [
      read,
      type("City", "Leeds"),
      type("Search help", "Password"),
      handoff("sensitive_field", FILL_DOCUMENTS),
    ],
  },
  { calls: [read, handoff("sensitive_field", CHECK)] },
  {
    calls: [
      read,
      type("Secret", "oak-12"),
      choose("Month *", "April"),
      follow("Job description"),
      read,
      handoff("ready_to_submit", READY),
    ],
  },
];

void test(
  "a passport's number in its own name, a password field read as a group or named by its value, a bank the page greys out once chosen, and a password field the person then shows as text stay out of the agent's reads, after a download too, the shown one takes none of the agent's text, nor a month of the date of birth the page then puts under another step any option, and an empty one reads empty",
  LIMIT,
  async () => {
    const turns = turnsIn("en", DOCUMENTS, DOCUMENT_TURNS);
    const app = await appWith("fill-person-documents", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, DOCUMENTS, "handoff");
      await shown(page.getByText(FILL_DOCUMENTS));
      const tab = tabPage(app, DOCUMENTS);
      const handBack = browserBar(page).getByRole("button", { name: say("browser.handBack") });
      await tab.locator("[name=pass]").fill(PASSPORT);
      await tab.locator("[name=code]").fill(CODE);
      await tab.locator("#word").fill(SECRET);
      await tab.locator("[name=bank]").selectOption("cedar");
      await tab.locator("[name=pin]").fill(PIN);
      await tab.locator("#month").selectOption("March");
      await handBack.click();
      await shown(page.getByText(CHECK), { timeout: STEP_MS });
      await tab.getByRole("button", { name: "Show secret" }).click();
      assert.equal(await tab.locator("#word").getAttribute("type"), "text");
      await tab.getByRole("button", { name: "Next step" }).click();
      await handBack.click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      // The reads after the person filled, after they showed the secret, and after a link the
      // agent followed gave a download, which leaves the page there.
      const [filled, shownAsText, downloaded] = heard(app.userData, "ac_browser_snapshot")
        .map(treeOf)
        .slice(-3);
      assert.ok(filled !== undefined && shownAsText !== undefined && downloaded !== undefined);
      for (const tree of [filled, shownAsText, downloaded])
        for (const value of [PASSPORT, CODE, SECRET, PIN]) assert.ok(!tree.includes(value), value);
      assert.match(filled, /textbox "Passport number \[hidden\]" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(filled, /group "Code word" \[ref=e\d+\]: \[hidden\]$/m);
      assert.match(filled, /textbox "City" \[ref=e\d+\]: Leeds$/m);
      // The person typed in it last, so it holds the focus. Its name was its value.
      assert.match(
        filled,
        /textbox "\[hidden\]" \[active\] \[ref=e\d+\]:\n +- \/placeholder: Password\n +- text: \[hidden\]$/m,
      );
      // The page greyed out the bank chosen, which is still the person's choice.
      assert.match(filled, /combobox "Bank name \[hidden\]" \[ref=e\d+\]:$/m);
      assert.match(filled, /option "Cedar Trust" \[disabled\]$/m);
      // The field the person left empty reads empty, though the agent searched the help for its name.
      assert.match(filled, /textbox "Password" \[ref=e\d+\]$/m);
      assert.match(filled, /textbox "Search help" \[ref=e\d+\]: Password$/m);
      // The list's first option is its word for no day yet, which tells nothing of the person.
      assert.match(filled, /combobox "Day \*" \[ref=e\d+\]:$/m);
      // The field reads as text now, and its ref, kept since it was a password's, still hides it.
      const ref = secretIn(filled);
      assert.ok(ref !== undefined);
      assert.equal(secretIn(shownAsText), ref);
      assert.equal(secretIn(downloaded), ref);
      // The field the read found the person's takes none of the agent's text as text either, and
      // the month the guard found theirs under the date of birth none of its options under Step 2.
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "acted",
        "acted",
        REFUSAL,
        REFUSAL,
      ]);
      assert.equal(await tab.locator("#word").inputValue(), SECRET);
      assert.equal(await tab.locator("#month").inputValue(), "March");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
