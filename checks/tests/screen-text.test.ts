import assert from "node:assert/strict";
import { test } from "node:test";
import { findScreenTextFaults } from "../screen-text.ts";

const screen = (text: string) => ({ path: "apps/desktop/src/renderer/Panel.tsx", text });
const messagesOf = (text: string) =>
  findScreenTextFaults([screen(text)]).map((finding) => finding.message);

void test("attributes that carry no words, and words from the message file, pass", () => {
  const text =
    '<button type="button" className="flex" aria-hidden="true" aria-label={t("menu.open")} title={label}>';
  assert.deepEqual(messagesOf(text), []);
});

void test("words written into an attribute a person reads are a fault", () => {
  for (const attribute of [
    'aria-label="Open menu"',
    "title='Delete'",
    'alt="Logo"',
    'placeholder="Your name"',
    'label={"Language"}',
    "description={`Saved`}",
  ]) {
    assert.deepEqual(messagesOf(`<Thing ${attribute} />`), [
      `Line 1 writes words into an attribute a person reads: ${attribute}`,
    ]);
  }
});

void test("a file outside a screen's code is not read", () => {
  const file = { path: "apps/desktop/scripts/build.ts", text: '<Thing title="Build" />' };
  assert.deepEqual(findScreenTextFaults([file]), []);
});

void test("a shared part's code in a package is read", () => {
  const file = { path: "packages/ui/src/Button.tsx", text: '<button aria-label="Close" />' };
  assert.equal(findScreenTextFaults([file]).length, 1);
});

void test("an attribute over several lines, or with spaces around =, is read whole", () => {
  assert.deepEqual(messagesOf('<Thing\n  aria-label={\n    "Settings"\n  }\n/>'), [
    'Line 2 writes words into an attribute a person reads: aria-label={ "Settings" }',
  ]);
  assert.deepEqual(messagesOf('<Thing aria-label = "Settings" />'), [
    'Line 1 writes words into an attribute a person reads: aria-label = "Settings"',
  ]);
});

void test("words anywhere in an attribute's expression are a fault, and keys are not", () => {
  for (const attribute of [
    'aria-label={open ? "Close" : "Open"}',
    'title={name ?? "Untitled"}',
    String.raw`aria-label={"Say \"hi\""}`,
  ]) {
    assert.deepEqual(messagesOf(`<Thing ${attribute} />`), [
      `Line 1 writes words into an attribute a person reads: ${attribute}`,
    ]);
  }
  assert.deepEqual(
    messagesOf('<Thing aria-label={open ? t("menu.close") : t("menu.open")} />'),
    [],
  );
});

void test("an attribute inside a comment is not read", () => {
  assert.deepEqual(messagesOf('// <Thing title="Settings" />\n{/* <Thing alt="Logo" /> */}'), []);
});

const mainCode = (text: string) => ({ path: "apps/desktop/src/main/menu.ts", text });
const codeMessagesOf = (text: string) =>
  findScreenTextFaults([mainCode(text)]).map((finding) => finding.message);

void test("words written into a label property or a title a person reads are a fault", () => {
  assert.deepEqual(codeMessagesOf('const choice = { value: "en", label: "English" };'), [
    'Line 1 writes words a person reads into the code: label: "English"',
  ]);
  assert.deepEqual(codeMessagesOf('document.title = "ApplyCalm";'), [
    'Line 1 writes words a person reads into the code: .title = "ApplyCalm"',
  ]);
  assert.deepEqual(codeMessagesOf('const item = { role: "quit", label: t("menu.quit") };'), []);
});

void test("a tool's description in the tool server is the agent's text, and passes", () => {
  const tool = 'Tool.make("ac_x", {\n  description: "The person\'s facts, as they saved them.",\n';
  const file = { path: "packages/harness-bridge/src/tools/profile.ts", text: tool };
  assert.deepEqual(findScreenTextFaults([file]), []);
});

void test("the same description anywhere else, or a label in the tool server, is a fault", () => {
  const description = 'description: "The person\'s facts."';
  const elsewhere = { path: "packages/harness-bridge/src/codex/session.ts", text: description };
  const label = { path: "packages/harness-bridge/src/tools/profile.ts", text: 'label: "Facts"' };
  assert.equal(findScreenTextFaults([elsewhere]).length, 1);
  assert.equal(findScreenTextFaults([label]).length, 1);
});

void test("words inside a template's ${…} are a fault, and names there are not", () => {
  const written = 'title={`${open ? "Open" : "Close"}`}';
  assert.deepEqual(messagesOf(`<Thing ${written} />`), [
    `Line 1 writes words into an attribute a person reads: ${written}`,
  ]);
  assert.deepEqual(messagesOf('<Thing title={`${count} / ${t("menu.open")}`} />'), []);
});

void test("words in a template inside another are a fault in an attribute too", () => {
  const written = 'title={`${open ? `Open ${amount}` : ""}`}';
  assert.deepEqual(messagesOf(`<Thing ${written} id="a" />`), [
    `Line 1 writes words into an attribute a person reads: ${written}`,
  ]);
  const deep = 'title={names.map((one) => ({ of: { it: "Open" } }))}';
  assert.equal(messagesOf(`<Thing ${deep} />`).length, 1);
  assert.deepEqual(messagesOf('<Thing title={`${open ? `${amount}` : ""}`} id="Open" />'), []);
  // A tag in it has attributes of its own, and those a person reads are read by themselves.
  const tag =
    '<b className="flex" dir={rtl ? "rtl" : "ltr"} title="Open">{on === "yes" && t("a.b")}</b>';
  assert.deepEqual(messagesOf(`<Thing label={${tag}} />`), [
    'Line 1 writes words into an attribute a person reads: title="Open"',
  ]);
});

void test("words in a template inside another are a fault in a property too", () => {
  const written = 'title: `${open ? `Open ${name}` : ""}`';
  assert.deepEqual(messagesOf(`const item = { ${written}, id: 1 };`), [
    `Line 1 writes words a person reads into the code: ${written}`,
  ]);
  assert.deepEqual(messagesOf('const item = { title: `${t("a.b")} ${count}`, id: "Id" };'), []);
});

void test("words in an attribute over two lines, or before a backslash, are a fault", () => {
  assert.equal(messagesOf('<Thing title="Open\n  the menu" />').length, 1);
  assert.equal(messagesOf('<Thing title="Open\\" id="a" />').length, 1);
});
