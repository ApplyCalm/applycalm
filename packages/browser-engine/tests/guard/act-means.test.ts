import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Act,
  type ActContext,
  decideAct,
  type Element,
  optionRefused,
} from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const PAGE = "https://ajira.orchard-lane.example/ombi";
const CONTEXT: ActContext = {
  page: PAGE,
  confirmedSites: [PAGE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const field = (name: string, more: Partial<Element> = {}): Element => ({
  role: "textbox",
  name,
  tag: "input",
  type: "text",
  inForm: true,
  ...more,
});
const verdictOf = (act: Act, element: Element, context = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};
const typed = (means?: string, text = "Rana"): Act => ({
  kind: "type",
  ref: "e1",
  text,
  ...(means === undefined ? {} : { means }),
});

void test("a field in a language the guard cannot read is filled once the agent says what it asks", () => {
  const name = field("Jina la kwanza");
  assert.equal(verdictOf(typed(), name), "refuse:needs_meaning");
  assert.equal(verdictOf(typed("Jina la kwanza"), name), "refuse:needs_meaning");
  assert.equal(verdictOf(typed("first name"), name), "allow");
});

void test("a private field in such a language is the person's once the agent says what it asks", () => {
  for (const [name, means] of [
    ["Namba ya kitambulisho cha taifa", "national ID number"],
    ["Tarehe ya kuzaliwa", "date of birth"],
    ["Akaunti ya benki", "bank account number"],
    ["Nywila", "password"],
    ["Namba ya pasipoti", "passport number"],
    ["Msimbo uliotumwa", "the verification code sent to the person"],
  ] as const) {
    assert.equal(verdictOf(typed(), field(name)), "refuse:needs_meaning", name);
    assert.equal(verdictOf(typed(means), field(name)), "refuse:sensitive_field", name);
  }
});

void test("what the agent says of a field never lets it in one the page's words name", () => {
  for (const name of ["Passport number", "Reisepassnummer", "生年月日", "رقم الهوية"])
    assert.equal(verdictOf(typed("first name"), field(name)), "refuse:sensitive_field", name);
  const password = field("Jina la kwanza", { type: "password" });
  assert.equal(verdictOf(typed("first name"), password), "refuse:sensitive_field");
});

void test("what the agent says of a field counts in English too, and names it with its group", () => {
  assert.equal(verdictOf(typed("passport number"), field("Reference")), "refuse:sensitive_field");
  const part = field("Namba", { groups: ["Pasipoti"] });
  assert.equal(verdictOf(typed("passport"), field("Number")), "refuse:sensitive_field");
  assert.equal(verdictOf(typed("number"), part), "refuse:needs_meaning");
  assert.equal(verdictOf(typed("value"), field("Kennitala")), "refuse:needs_meaning");
});

void test("a name as on an ID is filled once the agent says what it asks, and nothing else is", () => {
  const name = "Nama Sesuai KTP";
  const boxes = [
    field(name),
    field(name, { placeholder: name }),
    field(name, { placeholder: name, beside: "Nama Lengkap" }),
    // A no-break space, should a page's own words keep one.
    field("Nama\u00A0Sesuai KTP"),
    // A Latin "I" in a Cyrillic word.
    field("ПIБ (as on ID card)", { placeholder: "ПIБ (as on ID card)" }),
    field("ПIБ (as on ID card)", { placeholder: "ПІБ (as on ID card)" }),
  ];
  for (const box of boxes) {
    for (const means of [
      "full name",
      "full name as on ID card",
      "full name as on photo ID",
      "full name as on passport",
      "full name\u00A0as on ID card",
    ])
      assert.equal(verdictOf(typed(means), box), "allow", means);
    for (const means of ["ID card number", "address as on ID card", "date of birth"])
      assert.equal(verdictOf(typed(means), box), "refuse:sensitive_field", means);
  }
  const theirs = [
    field(name, { placeholder: "Nomor KTP" }),
    field(name, { placeholder: name, groups: ["Paspor"] }),
    field("Alamat Sesuai KTP", { placeholder: "Alamat Sesuai KTP" }),
    field(name, { role: "combobox", tag: "select" }),
    field(name, { placeholder: name, beside: "Nomor" }),
  ];
  for (const box of theirs)
    for (const means of ["full name", "full name as on ID card"])
      assert.equal(verdictOf(typed(means), box), "refuse:sensitive_field", means);
});

void test("a name as on an ID that the agent sees in a number's box leaves it the person's", () => {
  for (const name of ["Number", "Nomor", "Document number"])
    assert.equal(
      verdictOf(typed("full name as on ID card"), field(name)),
      "refuse:sensitive_field",
      name,
    );
});

void test("a choice, a tick and a moving key wait for the field's meaning as typing does", () => {
  const list = field("Mkoa", { role: "combobox", tag: "select" });
  const box = field("Nakubali masharti", { role: "checkbox", type: "checkbox" });
  const acts = [
    [{ kind: "select", ref: "e1", option: "Arusha" }, list, "region"],
    [{ kind: "check", ref: "e1", checked: true }, box, "agree to the terms"],
    [{ kind: "press", ref: "e1", key: "Tab" }, field("Jina"), "name"],
  ] as const;
  for (const [act, element, means] of acts) {
    assert.equal(verdictOf(act, element), "refuse:needs_meaning", act.kind);
    assert.equal(verdictOf({ ...act, means }, element), "allow", act.kind);
  }
});

void test("a file goes to its field without a meaning, as the file is the person's own", () => {
  const upload: Act = {
    kind: "upload",
    ref: "e1",
    path: "/workspace/applications/orchard-lane/cv.pdf",
  };
  assert.equal(verdictOf(upload, field("Wasifu", { type: "file", role: "button" })), "allow");
});

void test("the site is asked before the meaning", () => {
  const elsewhere = { ...CONTEXT, confirmedSites: [] };
  assert.equal(
    verdictOf(typed(), field("Jina la kwanza"), elsewhere),
    "handoff:site_not_confirmed",
  );
});

void test("an IBAN or a card number goes in no field, whatever the field asks", () => {
  const notes = field("Notes", { tag: "textarea" });
  for (const text of ["DE89 3704 0044 0532 0130 00", "4111 1111 1111 1111"]) {
    assert.equal(verdictOf(typed(undefined, text), notes), "refuse:bank_number", text);
    assert.equal(verdictOf(typed("first name", text), field("Jina")), "refuse:bank_number", text);
    const list = field("Account", { role: "combobox", tag: "select" });
    const select: Act = { kind: "select", ref: "e1", option: text };
    assert.equal(verdictOf(select, list), "refuse:bank_number", text);
  }
  for (const text of ["+34 600 123 456", "45000 - 50000 EUR", "2019-2023"])
    assert.equal(verdictOf(typed(undefined, text), notes), "allow", text);
});

void test("an option of a list is judged by every word it goes by, its label and its value", () => {
  const iban = "DE89 3704 0044 0532 0130 00";
  for (const words of [
    ["Main account", iban],
    [iban, "1"],
    ["Main", "4111111111111111"],
    ["", "", "4111 1111 1111 1111"],
  ])
    assert.equal(optionRefused(words), "bank_number", words.join());
  assert.equal(optionRefused(["Berlin", "city-10115", "10115"]), undefined);
});
