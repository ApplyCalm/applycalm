import assert from "node:assert/strict";
import { test } from "node:test";
import { findLayoutFaults } from "../logical-layout.ts";

const tsx = (text: string) => ({ path: "apps/desktop/src/renderer/Panel.tsx", text });
const css = (text: string) => ({ path: "apps/desktop/src/renderer/styles.css", text });
const messagesOf = (file: { path: string; text: string }) =>
  findLayoutFaults([file]).map((finding) => finding.message);

void test("start and end, and symmetric classes, pass", () => {
  const classes =
    "ms-2 me-4 ps-1 pe-3 start-0 end-0 text-start border-s rounded-e-md inset-x-0 px-2";
  assert.deepEqual(messagesOf(tsx(`<div className="${classes}" />`)), []);
  assert.deepEqual(messagesOf(css("margin-inline-start: 1rem;\ninset-inline-end: 0;")), []);
});

void test("left and right in a comment pass", () => {
  assert.deepEqual(messagesOf(tsx("// the list sits left of the browser\nconst a = 1;")), []);
  assert.deepEqual(messagesOf(css("/* left of the browser */\nmargin-inline: 0;")), []);
});

void test("a class or a value that names left or right is a fault", () => {
  for (const name of [
    "ml-2",
    "mr-auto",
    "pl-4",
    "pr-1",
    "left-0",
    "right-2",
    "border-l",
    "border-r-2",
    "rounded-l-md",
    "rounded-tr",
    "text-left",
    "float-right",
    "md:ml-2",
    "-mr-1",
    "left",
  ]) {
    assert.deepEqual(messagesOf(tsx(`<div className="flex ${name}" />`)), [
      `Line 1 names left or right: ${name}`,
    ]);
  }
});

void test("a style property that names left or right is a fault", () => {
  for (const line of [
    "margin-left: 4px;",
    "  left: 0;",
    "text-align: right;",
    "border-top-left-radius: 2px;",
  ]) {
    assert.deepEqual(messagesOf(css(line)), [`Line 1 names left or right: ${line.trim()}`]);
  }
});

void test("a file outside the app's code is not read", () => {
  assert.deepEqual(findLayoutFaults([{ path: "spikes/x/page.css", text: "left: 0;" }]), []);
});

void test("a shared part's code and style sheet in a package are read", () => {
  const part = { path: "packages/ui/src/Button.tsx", text: '<b className="ml-2" />' };
  const sheet = { path: "packages/ui/src/tokens.css", text: ".fold { left: 0; }" };
  assert.equal(findLayoutFaults([part, sheet]).length, 2);
});

void test("left and right in code outside a string pass", () => {
  const code =
    "const left = rect.left;\nconst [first, right] = pair;\nconst width = `${rect.right}px`;";
  assert.deepEqual(messagesOf(tsx(code)), []);
});

void test("a style in code that names left or right is a fault", () => {
  assert.deepEqual(messagesOf(tsx("<div style={{ marginLeft: 8, paddingRight: 4 }} />")), [
    "Line 1 names left or right: marginLeft",
    "Line 1 names left or right: paddingRight",
  ]);
  assert.deepEqual(messagesOf(tsx("<div style={{\n  left: 0,\n}} />")), [
    "Line 2 names left or right: left",
  ]);
  assert.deepEqual(messagesOf(tsx('node.style.borderTopRightRadius = "4px";')), [
    "Line 1 names left or right: borderTopRightRadius",
  ]);
});

void test("a position or a direction class that names a side is a fault", () => {
  for (const name of ["bg-left", "bg-right-top", "object-left", "object-right", "bg-linear-to-r"]) {
    assert.deepEqual(messagesOf(tsx(`<div className="flex ${name}" />`)), [
      `Line 1 names left or right: ${name}`,
    ]);
  }
});

void test("a four-value margin or padding with different left and right is a fault", () => {
  assert.deepEqual(messagesOf(css("margin: 0 1rem 0 0;")), [
    "Line 1 names left or right: margin: 0 1rem 0 0;",
  ]);
  assert.deepEqual(messagesOf(css("padding: 0 1rem;\nmargin: 1px 2px 3px 2px;")), []);
});

void test("a tool's description may say right, and a class in the tool server may not", () => {
  const path = "packages/harness-bridge/src/tools/profile.ts";
  const described = { path, text: 'const a = { description: "Their right to work." };' };
  assert.deepEqual(messagesOf(described), []);
  const classed = { path, text: 'const a = { className: "ml-2" };' };
  assert.deepEqual(messagesOf(classed), ["Line 1 names left or right: ml-2"]);
  const elsewhere = tsx('const a = { description: "Their right to work." };');
  assert.deepEqual(messagesOf(elsewhere), ["Line 1 names left or right: right"]);
});

void test("the main mouse button may have its name of the debugger protocol, and no more", () => {
  assert.deepEqual(messagesOf(tsx('const a = { type, button: "left", clickCount: 1 };')), []);
  assert.deepEqual(messagesOf(tsx('<div data-button="left" className="left-0" />')), [
    "Line 1 names left or right: left",
    "Line 1 names left or right: left-0",
  ]);
  assert.deepEqual(messagesOf(tsx('const a = { button: "left-2" };')), [
    "Line 1 names left or right: left-2",
  ]);
});

void test("each declaration of a line is read by itself", () => {
  assert.deepEqual(messagesOf(css("a { margin: 0; padding: 0; color: red; }")), []);
  const second = "a { margin: 1px 2px 3px 2px; padding: 0 1rem 0 0; }";
  assert.deepEqual(messagesOf(css(second)), [`Line 1 names left or right: ${second}`]);
});

void test("the marks of a comment inside a string of a style sheet hide no side", () => {
  const text = 'a { content: "/*"; }\nb { left: 0; }\n/* right: 0; */';
  assert.deepEqual(messagesOf(css(text)), ["Line 2 names left or right: b { left: 0; }"]);
});

void test("!important is no fourth value", () => {
  assert.deepEqual(messagesOf(css("a { margin: 1px 2px 3px !important; }")), []);
});
