// Lists a page opens from a button, on a real Chromium tab: the engine chooses in one only when the
// button's own marks say it opens a list box, and every other button stays refused and untouched.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const select = (name: string, option: string) => ({
  kind: "select" as const,
  role: "button",
  name,
  option,
});

void test("a button that says it opens a list box is chosen in, and no other", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("button-lists"),
    forms.pageUrl("button-lists"),
    [
      select("Region Choose one", "East"),
      select("Region Choose one", "الشمال"),
      select("Oven", "Stone oven"),
      select("Oven", "Gas oven"),
      select("Month of birth", "May"),
      select("Month", "May"),
      // The year a birth date shows is the person's, so the read hides the caption that holds it.
      select("[hidden]", "1991"),
      select("الشهر", "مايو"),
      select("Select one", "K7731905"),
      select("اختر خيارا", "29001011234567"),
      select("Choose one", "Orchard Savings"),
      select("اختر", "مصرف البستان"),
      select("Choose a month", "May"),
      select("Pick one", "Spring"),
      select("More details", "North"),
      select("Actions", "North"),
      select("Save draft", "North"),
      select("Send to", "North"),
    ],
  );
  assert.deepEqual(answers, [
    { refused: "no_such_option", options: ["North", "South", "الشمال"], more: false },
    { acted: true },
    { acted: true },
    // The page tried to send its form after the pick, so what it sent waits for the person.
    { handoff: "button_needs_human", pagePosted: true },
    { refused: "sensitive_field" },
    // The question stands beside the button, which shows only how to answer it, or an answer.
    ...Array.from({ length: 7 }, () => ({ refused: "sensitive_field" })),
    // The words beside the button and the name of its list ask it together.
    { refused: "sensitive_field" },
    { acted: true },
    // A part that folds out, a menu of commands, a plain button and one that sends its form.
    { refused: "not_a_choice" },
    { refused: "not_a_choice" },
    { refused: "not_a_choice" },
    { refused: "not_a_choice" },
  ]);
  assert.deepEqual(kept, {
    region: "الشمال",
    oven: "Gas oven",
    birth: "",
    season: "Spring",
    private: [],
    touched: [],
    open: [],
  });
  // An option of a list a button opens sends the form by its script, which is held.
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});

const click = (name: string) => ({ kind: "click" as const, role: "button", name });

void test(
  "a click on such a button names the choice to make, and any other goes to the person",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("button-list-clicks"),
      forms.pageUrl("button-lists"),
      [
        click("Region Choose one"),
        select("Region Choose one", "North"),
        click("Oven"),
        // The words "Date of birth" stand beside this one, and a click reads none beside it.
        click("Month"),
        select("Month", "May"),
        click("Month of birth"),
        click("Actions"),
        click("Save draft"),
        click("Send to"),
      ],
    );
    const PERSONS = { handoff: "button_needs_human" };
    assert.deepEqual(answers, [
      { refused: "list_button" },
      { acted: true },
      { refused: "list_button" },
      { refused: "list_button" },
      { refused: "sensitive_field" },
      // No choice works in the person's own list, a menu of commands, a plain button or one that sends.
      PERSONS,
      PERSONS,
      PERSONS,
      PERSONS,
    ]);
    assert.deepEqual(kept, {
      region: "North",
      oven: "",
      birth: "",
      season: "",
      private: [],
      touched: [],
      open: [],
    });
  },
);
