// Which elements of a read the agent may act on, with the role and name the guard decides by
// (ARCHITECTURE §4.4 and §4.5). The acts themselves run on a real tab in snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";

const seen = (tree: string) => Object.fromEntries(elementsOf(tree));

void test("each element's line gives its ref, its role and its name", () => {
  const tree = [
    "- generic [ref=e1]:",
    '  - textbox "First name *" [ref=f1e17]',
    '  - textbox "Email" [ref=e3]: rana@example.com',
    '  - checkbox "I agree" [checked] [ref=e9] [cursor=pointer]',
    "  - iframe [ref=e8]:",
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e1: { role: "generic", name: "" },
    f1e17: { role: "textbox", name: "First name *" },
    e3: { role: "textbox", name: "Email" },
    e9: { role: "checkbox", name: "I agree" },
    e8: { role: "iframe", name: "" },
  });
});

void test("a name Playwright quotes or escapes reads back as the page wrote it", () => {
  const tree = [
    "- 'button \"Apply: now\" [ref=e4]'",
    "- 'button \"Rana''s CV: upload\" [ref=e5]':",
    '- button "Say \\"hi\\"" [ref=e6]',
    '- button "Send [ref=e99]" [ref=e7]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e4: { role: "button", name: "Apply: now" },
    e5: { role: "button", name: "Rana's CV: upload" },
    e6: { role: "button", name: 'Say "hi"' },
    e7: { role: "button", name: "Send [ref=e99]" },
  });
});

void test("text, a link's address and a line that does not parse name no element", () => {
  const tree = [
    '- text: "- button \\"Submit\\" [ref=e10]"',
    "- paragraph [ref=e11]: Sign up [ref=e12]",
    "- /url: greenhouse",
    "- 'button \"Broken [ref=e13]",
    '- button "Unclosed [ref=e14]',
    "- Button [ref=e15]",
  ].join("\n");
  assert.deepEqual(seen(tree), { e11: { role: "paragraph", name: "" } });
});

void test("an element in a named group or radio group carries the names of the groups around it", () => {
  const tree = [
    "- generic [ref=e2]:",
    '  - group "Date of birth" [ref=e3]:',
    "    - text: Date of birth",
    '    - combobox "Day" [ref=e5]:',
    '      - option "1" [selected]',
    '    - combobox "Month" [ref=e6]',
    '  - group "Passport" [ref=e8]:',
    '    - radiogroup "Do you hold one?" [ref=e9]:',
    '      - radio "Yes" [ref=e10]',
    '  - textbox "Email" [ref=e11]',
    "  - group [ref=e12]:",
    '    - textbox "Notes" [ref=e13]',
    "  - iframe [ref=e14]:",
    '    - textbox "Card" [ref=f1e2]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e2: { role: "generic", name: "" },
    e3: { role: "group", name: "Date of birth" },
    e5: { role: "combobox", name: "Day", groups: ["Date of birth"] },
    e6: { role: "combobox", name: "Month", groups: ["Date of birth"] },
    e8: { role: "group", name: "Passport" },
    e9: { role: "radiogroup", name: "Do you hold one?", groups: ["Passport"] },
    e10: { role: "radio", name: "Yes", groups: ["Passport", "Do you hold one?"] },
    e11: { role: "textbox", name: "Email" },
    e12: { role: "group", name: "" },
    e13: { role: "textbox", name: "Notes" },
    e14: { role: "iframe", name: "" },
    f1e2: { role: "textbox", name: "Card" },
  });
});

void test("a named group with no ref, a list, a region, a form, a dialog, a table or a combobox names the elements under it, past a blank line", () => {
  const tree = [
    '- group "Date of birth":',
    '  - combobox "Day" [ref=e2]',
    "",
    '  - spinbutton "Year" [ref=e3]',
    '- listbox "Year of birth" [ref=e4]:',
    '  - option "1990" [ref=e5]',
    '- region "Bank details" [ref=e6]:',
    '  - form "Payment" [ref=e7]:',
    '    - textbox "Holder" [ref=e8]',
    '- textbox "Email" [ref=e9]',
    '- list "Date of birth":',
    "  - listitem:",
    '    - spinbutton "Year" [ref=e10]',
    '- dialog "Bank details" [ref=e11]:',
    '  - textbox "Holder" [ref=e12]',
    '- table "Passport":',
    "  - row:",
    '    - textbox "Number" [ref=e13]',
    '- combobox "Year of birth" [ref=e14]:',
    '  - textbox "Select..." [ref=e15]',
    "  - listbox:",
    '    - option "1990" [ref=e16]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e2: { role: "combobox", name: "Day", groups: ["Date of birth"] },
    e3: { role: "spinbutton", name: "Year", groups: ["Date of birth"] },
    e4: { role: "listbox", name: "Year of birth" },
    e5: { role: "option", name: "1990", groups: ["Year of birth"], inList: true },
    e6: { role: "region", name: "Bank details" },
    e7: { role: "form", name: "Payment", groups: ["Bank details"] },
    e8: { role: "textbox", name: "Holder", groups: ["Bank details", "Payment"] },
    e9: { role: "textbox", name: "Email" },
    e10: { role: "spinbutton", name: "Year", groups: ["Date of birth"] },
    e11: { role: "dialog", name: "Bank details" },
    e12: { role: "textbox", name: "Holder", groups: ["Bank details"] },
    e13: { role: "textbox", name: "Number", groups: ["Passport"] },
    e14: { role: "combobox", name: "Year of birth" },
    e15: { role: "textbox", name: "Select...", groups: ["Year of birth"], inList: true },
    e16: { role: "option", name: "1990", groups: ["Year of birth"], inList: true },
  });
});

void test("an element the read shows under a list box, a combobox or an option, named or not, is in a list", () => {
  const tree = [
    '- listbox "Languages" [ref=e1]:',
    '  - option "Arabic" [ref=e2]',
    '  - checkbox "English" [ref=e3]',
    "- listbox [ref=e4]:",
    '  - group "More":',
    '    - checkbox "French" [ref=e5]',
    '- combobox "Country" [ref=e6]:',
    '  - option "Spain" [ref=e7]',
    '- option "Other" [ref=e8]:',
    '  - checkbox "Other language" [ref=e9]',
    '- list "Skills":',
    '  - checkbox "Go" [ref=e10]',
    '- checkbox "I agree" [ref=e11]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e1: { role: "listbox", name: "Languages" },
    e2: { role: "option", name: "Arabic", groups: ["Languages"], inList: true },
    e3: { role: "checkbox", name: "English", groups: ["Languages"], inList: true },
    e4: { role: "listbox", name: "" },
    e5: { role: "checkbox", name: "French", groups: ["More"], inList: true },
    e6: { role: "combobox", name: "Country" },
    e7: { role: "option", name: "Spain", groups: ["Country"], inList: true },
    e8: { role: "option", name: "Other" },
    e9: { role: "checkbox", name: "Other language", inList: true },
    e10: { role: "checkbox", name: "Go", groups: ["Skills"] },
    e11: { role: "checkbox", name: "I agree" },
  });
});

void test("each role its author alone names that holds fields names them, and a row, a cell or a list's item, named from what it holds, does not", () => {
  const tree = [
    '- search "Passport lookup":',
    '  - textbox "Number" [ref=e1]',
    '- grid "Bank details":',
    '  - row "Holder Number":',
    '    - gridcell "Number":',
    '      - textbox "Value" [ref=e2]',
    '- tabpanel "Date of birth" [ref=e3]:',
    '  - spinbutton "Year" [ref=e4]',
    '- alertdialog "Card":',
    '  - textbox "Number" [ref=e5]',
    '- treegrid "Identity":',
    '  - textbox "Number" [ref=e6]',
    "- list:",
    '  - listitem "Date of birth":',
    '    - textbox "Nickname" [ref=e7]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e1: { role: "textbox", name: "Number", groups: ["Passport lookup"] },
    e2: { role: "textbox", name: "Value", groups: ["Bank details"] },
    e3: { role: "tabpanel", name: "Date of birth" },
    e4: { role: "spinbutton", name: "Year", groups: ["Date of birth"] },
    e5: { role: "textbox", name: "Number", groups: ["Card"] },
    e6: { role: "textbox", name: "Number", groups: ["Identity"] },
    e7: { role: "textbox", name: "Nickname" },
  });
});
