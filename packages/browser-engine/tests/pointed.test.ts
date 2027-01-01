import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Look } from "../src/point-looks.ts";
import { candidatesOf, fieldAgain, fieldsIn } from "../src/pointed.ts";

const PAGE = "http://127.0.0.1:4173/apply?step=1#top";
const AT = "http://127.0.0.1:4173/apply";

const FORM = `- generic [ref=e1]:
  - heading "Baker" [level=1] [ref=e2]
  - textbox "City *" [ref=e3]: Lisbon
  - text: Where do you live?
  - textbox "Type your response" [ref=e4]
  - radiogroup "May you work here?" [ref=e5]:
    - radio "Yes" [checked] [ref=e6]
    - radio "No" [ref=e7]
  - group "Schools" [ref=e8]:
    - textbox "School" [ref=e9]
    - textbox "School" [ref=e10]
  - combobox "Country" [expanded] [ref=e11]:
    - textbox [ref=e12]
    - listbox [ref=e13]:
      - option "Portugal" [ref=e14]
  - textbox "Hidden trap"
  - button "Submit application" [ref=e15]`;

const PLAIN: Look = {
  answers: false,
  named: false,
  labelled: false,
  holds: [],
  item: [],
  shown: "",
};
/** What a page tells of its elements: nothing of note, but for those of `known`. */
interface Known {
  readonly known?: Readonly<Record<string, Partial<Look>>>;
  readonly typed?: readonly string[];
  readonly radios?: ReadonlyMap<string, string>;
  readonly chips?: readonly string[];
}
const fields = (
  tree = FORM,
  { known = {}, typed = [], radios = new Map(), chips = [] }: Known = {},
) => {
  const looks = candidatesOf(tree).map(({ ref }) => [ref, { ...PLAIN, ...known[ref] }] as const);
  return fieldsIn(tree, PAGE, { looks: new Map(looks), radios, typed, chips });
};
const at = (ref: string, tree = FORM, known?: Known) => {
  const found = fields(tree, known).find((each) => each.ref === ref);
  assert.ok(found, `no field at ${ref}`);
  return found;
};
const named = (ref: string, tree?: string, known?: Known) => at(ref, tree, known).field;
const question = (ref: string, tree?: string, known?: Known) => named(ref, tree, known).question;

void describe("the fields a person can point at", () => {
  void it("names a field by its question and its kind, and says nothing of what it holds", () => {
    const city = { question: "City *", kind: "textbox", over: "Baker", nth: 1, of: 1, page: AT };
    assert.deepEqual(named("e3"), city);
    assert.equal(JSON.stringify(fields()).includes("Lisbon"), false);
  });

  void it("names a field by the words beside it when its own only say how to answer", () => {
    assert.equal(question("e4"), "Where do you live?");
  });

  void it("means the question by each of its answers", () => {
    const { field } = at("e5");
    assert.deepEqual(field, {
      question: "May you work here?",
      kind: "radiogroup",
      over: "Baker",
      nth: 1,
      of: 1,
      page: AT,
    });
    assert.deepEqual(
      [at("e6"), at("e7")],
      [
        { ref: "e6", field, within: "e5" },
        { ref: "e7", field, within: "e5" },
      ],
    );
  });

  void it("counts the fields that read the same, and keeps their group", () => {
    const school = { question: "School", kind: "textbox", group: "Schools", over: "Baker" };
    assert.deepEqual(
      [named("e9"), named("e10")],
      [
        { ...school, nth: 1, of: 2, page: AT },
        { ...school, nth: 2, of: 2, page: AT },
      ],
    );
  });

  void it("leaves out the parts of a list and what nothing can be done with", () => {
    const refs = fields().map(({ ref }) => ref);
    assert.deepEqual(refs, ["e3", "e4", "e5", "e6", "e7", "e9", "e10", "e11", "e15"]);
  });

  void it("cuts a long question, and says nothing in place of a value the read hid", () => {
    const tree = `- textbox "Date of birth [hidden]" [ref=e2]\n- textbox "${"w".repeat(300)}" [ref=e3]`;
    assert.equal(question("e2", tree), "Date of birth");
    assert.equal(question("e3", tree).length, 200);
  });

  void it("has no name for a field of a frame it could not look into", () => {
    const city = fieldsIn(FORM, PAGE, {
      looks: new Map(),
      radios: new Map(),
      typed: [],
      chips: [],
    }).find(({ ref }) => ref === "e3");
    assert.equal(city?.field.question, "");
  });
});

/** A button at e2 that opens a list, with `words` on it. */
const list = (words: string, more = {}) => ({
  known: { e2: { answers: true, shown: words, ...more } },
});

void describe("a name that may be an answer", () => {
  void it("is no question of a button that shows an answer", () => {
    const tree = `- text: Degree\n- button "Master" [ref=e2]`;
    assert.equal(question("e2", tree, list("Master")), "Degree");
    // With nothing beside it the button has no name of its own.
    const alone = `- button "jane@example.com" [ref=e2]`;
    assert.equal(question("e2", alone, list("jane@example.com")), "");
    assert.equal(question("e2", `- button "Lisbon" [ref=e2]`, list("Lisbon")), "");
  });

  void it("is left out of a label that says the question too", () => {
    const tree = `- button "Location, Lisbon selected" [ref=e2]`;
    assert.equal(question("e2", tree, list("Lisbon", { named: true })), "Location");
    const outside = `- button "If you moved, where to? Lisbon" [ref=e2]`;
    const labelled = list("Lisbon", { named: true, labelled: true });
    assert.equal(question("e2", outside, labelled), "If you moved, where to?");
    const combobox = `- combobox "Age Ten" [ref=e2]: Ten`;
    assert.equal(question("e2", combobox, { known: { e2: { holds: ["Ten"] } } }), "Age");
    const said = `- 'textbox "Phone: +351 912" [ref=e2]': +351 912`;
    assert.equal(question("e2", said, { known: { e2: { holds: ["+351 912"] } } }), "Phone:");
  });

  void it("is left out of a button with a file's name, an address or a number on it", () => {
    for (const name of ["Jane Doe CV.pdf", "jane@example.com", "Call +351 912 345 678"])
      assert.equal(question("e2", `- button "${name}" [ref=e2]`), "", name);
    const remove = `- button "Remove Arabic" [ref=e2]`;
    assert.equal(
      question("e2", remove, { known: { e2: { named: true, item: ["Arabic"] } } }),
      "Remove",
    );
    const change = `- button "Change Orchard Lane" [ref=e2]`;
    assert.equal(question("e2", change, { typed: ["Orchard Lane"] }), "Change");
  });

  void it("is never taken from the words beside a field", () => {
    const tree = `- text: Languages\n- text: Arabic\n- combobox [ref=e2]`;
    assert.equal(question("e2", tree, { known: { e2: { holds: ["Arabic"] } } }), "Languages");
    const note = `- text: You wrote Orchard Lane\n- textbox [ref=e2]`;
    assert.equal(question("e2", note, { typed: ["Orchard Lane"] }), "You wrote");
  });
});

void describe("the choices of a question", () => {
  void it("name none, and give the words over the first of them", () => {
    const tree = `- text: Shift
- radio "Early" [checked] [ref=e2]
- text: Early
- radio "Late" [ref=e3]
- text: Late Contract
- radio "Full time" [ref=e4]`;
    const radios = new Map([
      ["e2", "e2"],
      ["e3", "e2"],
      ["e4", "e4"],
    ]);
    const shift = { question: "Shift", kind: "radio", nth: 1, of: 1, page: AT };
    assert.deepEqual(
      [named("e2", tree, { radios }), named("e3", tree, { radios })],
      [shift, shift],
    );
    assert.equal(question("e2", tree), "", "a radio nothing asks at has no name");
  });

  void it("are none in a group of a lone box to tick, which is a question of its own", () => {
    const tree = `- group "Privacy" [ref=e2]:\n  - checkbox "I agree" [ref=e3]`;
    assert.deepEqual(
      fields(tree).map(({ ref, field }) => [ref, field.question, field.group]),
      [["e3", "I agree", "Privacy"]],
    );
  });
});

const own = (tree: string, more: Partial<Look> = {}) =>
  question("e2", tree, { known: { e2: { named: true, ...more } } });

void describe("a label that tells an answer the page does not show on the button", () => {
  void it("gives only the words before the answer", () => {
    const date = `- button "Choose date, selected date is May 12, 1990" [ref=e2]`;
    assert.equal(own(date), "Choose date");
    const country = `- button "Change country, selected Portugal (+351)" [ref=e2]`;
    assert.equal(own(country, { answers: true, shown: "+351" }), "Change country");
    assert.equal(own(`- button "Country - Portugal" [ref=e2]`), "Country");
  });

  void it("gives none when those words may be the answer", () => {
    assert.equal(own(`- button "Born 12 May 1990" [ref=e2]`), "");
    const flag = `- text: Phone\n- button "Portugal selected" [ref=e2]`;
    assert.equal(own(flag, { answers: true }), "Phone");
  });

  void it("is whole when it says what the button shows", () => {
    const tree = `- button "Save, and go on to step 2" [ref=e2]`;
    assert.equal(own(tree, { shown: "Save, and go on to step 2" }), "Save, and go on to step 2");
  });
});

void describe("a name with the page's words and an answer in it", () => {
  void it("keeps the words and drops what a field in the label holds", () => {
    const phone = `- textbox "Phone +351 912345678" [ref=e2]: "912345678"`;
    assert.equal(
      question("e2", phone, { known: { e2: { holds: ["+351", "912345678"] } } }),
      "Phone",
    );
    const other = `- 'checkbox "Other: gardening" [ref=e2]'`;
    assert.equal(question("e2", other, { typed: ["gardening"] }), "Other:");
  });

  void it("drops an email address and a phone number wherever they stand", () => {
    const news = `- checkbox "Send updates to jane@example.com" [ref=e2]`;
    assert.equal(question("e2", news), "Send updates to");
    const code = `- textbox "The code we sent to +351 912 345 678" [ref=e2]`;
    assert.equal(question("e2", code), "The code we sent to");
  });

  void it("keeps dates, pairs of years or amounts, and the types of a file", () => {
    for (const name of [
      "Free from 01/09/2026?",
      "Your degree in 2023/2024",
      "Pay of 30000-40000",
    ]) {
      const tree = `- radiogroup "${name}" [ref=e2]:\n  - radio "Yes" [ref=e3]\n  - radio "No" [ref=e4]`;
      assert.equal(question("e2", tree), name);
    }
    const file = "Resume/CV (.pdf, .docx)";
    assert.equal(question("e2", `- button "${file}" [ref=e2]`), file);
  });

  void it("loses no word of a question to the words on its list", () => {
    const tree = `- button "Country of residence Select a country" [ref=e2]`;
    const known = list("Select a country", { named: true, labelled: true });
    assert.equal(question("e2", tree, known), "Country of residence");
    const alone = `- button "Highest degree?" [ref=e2]`;
    const degree = list("Select your degree", { named: true, labelled: true });
    assert.equal(question("e2", alone, degree), "Highest degree?");
  });

  void it("drops a value of a script with no spaces, and a short name", () => {
    const [china, chosen, chinaChosen] = [
      "\u4e2d\u56fd",
      "\u5df2\u9009",
      "\u5df2\u9009\u4e2d\u56fd",
    ];
    const tree = `- button "${chinaChosen}" [ref=e2]`;
    assert.equal(question("e2", tree, list(china, { named: true, labelled: true })), chosen);
    const hello = `- text: Hello Ana, why us?\n- textbox [ref=e2]`;
    assert.equal(question("e2", hello, { typed: ["Ana"] }), "Hello , why us?");
    const no = `- textbox "No of years" [ref=e2]`;
    assert.equal(question("e2", no, { typed: ["No"] }), "No of years");
  });

  void it("drops the chips the page draws above a field", () => {
    const tree = `- text: Languages\n- text: Arabic\n- button "Remove" [ref=e1]\n- textbox [ref=e2]`;
    assert.equal(question("e2", tree, { chips: ["Arabic"] }), "Languages");
  });
});

const TWO_SETS = `- group "Eligibility" [ref=e1]:
  - text: May you work here?
  - radio "Yes" [ref=e2]
  - radio "No" [ref=e3]
  - text: Do you need a visa?
  - radio "Yes" [ref=e4]
  - radio "No" [ref=e5]`;

void describe("a group of several questions", () => {
  void it("is the group of each, and the question of none", () => {
    const radios = new Map([
      ["e2", "e2"],
      ["e3", "e2"],
      ["e4", "e4"],
      ["e5", "e4"],
    ]);
    const { question: asks, group } = named("e5", TWO_SETS, { radios });
    assert.deepEqual([asks, group], ["Do you need a visa?", "Eligibility"]);
  });

  void it("is not named by what was typed under it", () => {
    const tree = `- heading "Mill and Sons" [ref=e1]
- textbox "Job title" [ref=e2]
- heading "Orchard" [ref=e3]
- textbox "Job title" [ref=e4]`;
    const { group, over, nth, of } = named("e4", tree, { typed: ["Mill and Sons", "Orchard"] });
    assert.deepEqual([group, over, nth, of], [undefined, undefined, 2, 2]);
  });

  void it("keeps a word of its own that is also a list's answer, but is no answer alone", () => {
    const tree = `- combobox "Country" [ref=e1]
- group "May you work in Portugal?" [ref=e2]:
  - radio "Yes" [ref=e3]
  - radio "No" [ref=e4]
- heading "Portugal" [ref=e5]
- textbox "Tax number" [ref=e6]`;
    const radios = new Map([
      ["e3", "e3"],
      ["e4", "e3"],
    ]);
    const more = { known: { e1: { holds: ["Portugal"] } }, radios };
    assert.equal(named("e3", tree, more).question, "May you work in Portugal?");
    assert.equal(named("e6", tree, more).over, undefined);
  });
});

const COMPANIES = `- group "Current employer" [ref=e1]:
  - textbox "Company" [ref=e2]
- group "Previous employer" [ref=e3]:
  - textbox "Company" [ref=e4]`;
const HEADED = `- heading "Current employer" [ref=e1]
- textbox "Company" [ref=e2]
- heading "Previous employer" [ref=e3]
- textbox "Company" [ref=e4]`;

void describe("a field told again", () => {
  void it("is found by a later read under the ref that read gives it", () => {
    assert.equal(fieldAgain(fields(FORM.replaceAll("ref=e", "ref=f")), named("e3")), "f3");
  });

  void it("is not found once its question, its kind or its page changed", () => {
    const told = named("e3");
    assert.equal(fieldAgain(fields(FORM.replace("City *", "Town")), told), undefined);
    const other = FORM.replace('textbox "City', 'combobox "City');
    assert.equal(fieldAgain(fields(other), told), undefined);
    assert.equal(fieldAgain(fields(), { ...told, page: `${AT}/2` }), undefined);
  });

  void it("is not found with no name of its own, or as one of several that read the same", () => {
    const nameless = `- textbox [ref=e2]`;
    assert.equal(fieldAgain(fields(nameless), named("e2", nameless)), undefined);
    assert.equal(fieldAgain(fields(), named("e10")), undefined);
  });

  void it("is told apart by its group, or by the heading over it, wherever the page moves it", () => {
    for (const tree of [COMPANIES, HEADED]) {
      const told = named("e4", tree);
      assert.deepEqual([told.group, told.nth, told.of], ["Previous employer", 1, 1]);
      const lines = tree.split("\n");
      const turned = [...lines.slice(2), ...lines.slice(0, 2)].join("\n");
      assert.equal(fieldAgain(fields(turned), told), "e4");
      const gone = turned.replace("Previous employer", "First employer");
      assert.equal(fieldAgain(fields(gone), told), undefined);
    }
  });

  void it("is not taken for a field of that name in another step of the form", () => {
    const work = `- heading "Work" [ref=e1]\n- textbox "Start date" [ref=e2]`;
    const school = work.replace("Work", "Education");
    assert.equal(fieldAgain(fields(school), named("e2", work)), undefined);
    assert.equal(fieldAgain(fields(work), named("e2", work)), "e2");
  });

  void it("is found though the words of its question were typed elsewhere since", () => {
    const tree = `- heading "Baker" [ref=e1]\n- textbox "Do you live in Portugal?" [ref=e2]`;
    const since = fields(tree, { typed: ["Portugal", "Baker"] });
    assert.equal(since[0]?.field.question, "Do you live in ?");
    assert.equal(fieldAgain(since, named("e2", tree)), "e2");
  });
});
