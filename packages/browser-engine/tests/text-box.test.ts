// What stands in a box the page builds itself, and whether a name may hold a part of it (ARCHITECTURE
// §4.4). What a real page does with one is tested in marks.e2e.ts of the desktop app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type BoxNode, holdsIn, lookIn, standsIn, textsInBox } from "../src/text-box.ts";

const text = (data: string): BoxNode => ({ nodeName: "#text", nodeType: 3, data });
const node = (more: Partial<BoxNode>): BoxNode => ({ nodeName: "DIV", nodeType: 1, ...more });

void test("a box holds its own text and not a control's in it, though the two share a word", () => {
  const clear = node({ matches: (which) => which.startsWith("button"), childNodes: [text("X")] });
  const hint = node({ checkVisibility: () => false, childNodes: [text("Write it here")] });
  const lines = node({ childNodes: [text("PX-"), node({ childNodes: [text("5520-17")] })] });
  const look = lookIn(node({ childNodes: [clear, hint, lines, text("\u200B")] }));
  assert.deepEqual(textsInBox(look, ["textbox"]), ["PX-", "5520-17"]);
  assert.deepEqual(textsInBox(look, ["group"]), []);
});

void test("what shows in a shadow root or a slot of a box, or in a part with no box of its own, is in it", () => {
  const styled = (display: string, visibility: string, more: Partial<BoxNode>): BoxNode => ({
    ...node({ checkVisibility: () => false, ...more }),
    ownerDocument: { defaultView: { getComputedStyle: () => ({ display, visibility }) } },
  });
  const inShadow = { childNodes: [node({ childNodes: [text("PX-5520-17")] })] };
  const host = node({ shadowRoot: inShadow, childNodes: [text("Shown in no slot")] });
  assert.deepEqual(textsInBox(lookIn(host), ["textbox"]), ["PX-5520-17"]);
  assert.deepEqual(textsInBox(lookIn(node({ childNodes: [host] })), ["textbox"]), ["PX-5520-17"]);
  const slot = (given: readonly BoxNode[]) =>
    styled("contents", "visible", { assignedNodes: () => given, childNodes: [text("Mill Lane")] });
  const slotted = lookIn(node({ shadowRoot: { childNodes: [slot([text("PX-5520-17")])] } }));
  assert.deepEqual(textsInBox(slotted, ["textbox"]), ["PX-5520-17"]);
  const kept = lookIn(node({ shadowRoot: { childNodes: [slot([])] } }));
  assert.deepEqual(textsInBox(kept, ["textbox"]), ["Mill Lane"]);

  const own = { childNodes: [text("PX-5520-17"), node({ childNodes: [text("Leeds")] })] };
  const held = (one: BoxNode) => textsInBox(lookIn(node({ childNodes: [one] })), ["textbox"]);
  assert.deepEqual(held(styled("contents", "visible", own)), ["PX-5520-17", "Leeds"]);
  assert.deepEqual(held(styled("contents", "hidden", own)), ["Leeds"]);
  assert.deepEqual(held(styled("none", "visible", own)), []);
  // Hidden itself, with a part its page shows again.
  const hides = { checkVisibility: (how: object) => !("visibilityProperty" in how) };
  assert.deepEqual(held(styled("block", "hidden", { ...own, ...hides })), ["Leeds"]);
});

void test("the caption of a tick box in a box is the page's, and the person's where they can write in it", () => {
  const label = (control: unknown, data: string, more: Partial<BoxNode> = {}) =>
    node({ nodeName: "LABEL", control, childNodes: [text(data)], ...more });
  const childNodes = [
    label({ type: "checkbox" }, "Savings"),
    label({ type: "radio" }, "Nest", { isContentEditable: true }),
    label({ type: "radio" }, "Elm", { matches: (which) => which.startsWith("[contenteditable]") }),
    label({ type: "text" }, "Mill"),
    label(null, "Lane"),
    text("Ref 2468"),
  ];
  const own = textsInBox(lookIn(node({ childNodes })), ["textbox"]);
  assert.deepEqual(own, ["Ref 2468", "Lane", "Mill", "Elm", "Nest"]);
  for (const more of [{ isContentEditable: true }, { getAttribute: () => "false" }]) {
    const texts = textsInBox(lookIn(node({ childNodes, ...more })), ["textbox"]);
    assert.ok(texts.includes("Savings"));
  }
});

void test("what a person writes inside the caption of a tick box, or of a box nobody can write in, is theirs", () => {
  const blank = node({
    nodeName: "SPAN",
    isContentEditable: true,
    childNodes: [text("Mill Lane")],
  });
  const other = node({ control: { type: "radio" }, childNodes: [text("Other"), blank] });
  assert.deepEqual(textsInBox(lookIn(node({ childNodes: [other] })), ["textbox"]), ["Mill Lane"]);
  const initials = node({ isContentEditable: true, childNodes: [text("MM")] });
  const look = lookIn(node({ childNodes: [text("DD"), initials] }));
  assert.deepEqual(textsInBox(look, ["textbox"]), ["MM"]);
});

void test("a box with a chosen tick box in it holds something, though its caption is the page's", () => {
  const box = (checked: boolean) => {
    const control = { type: "radio", checked };
    return lookIn(node({ childNodes: [node({ control, childNodes: [text("Savings")] })] }));
  };
  assert.deepEqual(textsInBox(box(true), ["textbox"]), []);
  assert.equal(holdsIn(box(true), ["textbox"]), true);
  assert.equal(holdsIn(box(true), ["group"]), false);
  assert.equal(holdsIn(box(false), ["textbox"]), false);
  assert.equal(holdsIn(lookIn(node({ childNodes: [text("PX-5520")] })), ["textbox"]), true);
});

void test("words that only say to choose are the page's, and the person's where they can write in it", () => {
  for (const words of ["Select...", "Choose one", "YYYY", "اختر"]) {
    const box = { childNodes: [text(words)] };
    assert.deepEqual(textsInBox(lookIn(node(box)), ["textbox"]), [], words);
    const open = lookIn(node({ ...box, isContentEditable: true }));
    assert.deepEqual(textsInBox(open, ["textbox"]), [words]);
  }
  for (const words of ["1990", "Savings account", "Mill Lane"])
    assert.deepEqual(textsInBox(lookIn(node({ childNodes: [text(words)] })), ["textbox"]), [words]);
});

void test("once a person could write in a box, all that its page locked in it is theirs", () => {
  const other = { control: { type: "checkbox" }, childNodes: [text("Other"), text("Asthma")] };
  const locked = lookIn(node({ childNodes: [text("Mark"), node(other)] }));
  assert.equal(locked.openParts, 0);
  assert.deepEqual(textsInBox(locked, ["textbox"]), []);
  assert.deepEqual(textsInBox(locked, ["textbox"], 1), ["Mark", "Other", "Asthma"]);
  assert.equal(holdsIn(locked, ["textbox"], 1), true);
  // What a person writes in a part adds lines to it, and no part.
  const line = node({ isContentEditable: true, childNodes: [text("Leeds")] });
  const part = node({ isContentEditable: true, childNodes: [line] });
  const open = lookIn(node({ childNodes: [text("Select..."), node(other), part] }));
  assert.equal(open.openParts, 1);
  assert.deepEqual(textsInBox(open, ["textbox"], 1), ["Leeds"]);
  // Its page locked one of two parts.
  assert.deepEqual(textsInBox(open, ["textbox"], 2), ["Select...", "Leeds", "Other", "Asthma"]);
  assert.equal(lookIn(node({ isContentEditable: true, childNodes: [part] })).openParts, 1);
});

void test("words to choose with a digit in them may be a number a person wrote", () => {
  const look = lookIn(node({ childNodes: [text("MARK123456")] }));
  assert.deepEqual(textsInBox(look, ["textbox"]), ["MARK123456"]);
});

void test("a box that draws its own text inside a button of its shadow root holds that text", () => {
  const shown = { ...text("PX-5520-17"), assignedSlot: {} };
  const slot = node({ nodeName: "SLOT", assignedNodes: () => [shown] });
  const button = node({ matches: (which) => which.startsWith("button"), childNodes: [slot] });
  const box = node({
    shadowRoot: { childNodes: [button] },
    childNodes: [shown, { ...text("Shown in no slot"), assignedSlot: null }],
  });
  assert.deepEqual(textsInBox(lookIn(box), ["textbox"]), ["PX-5520-17"]);
});

void test("a form in a box whose field has the name of what a slot is asked for is read as any part", () => {
  const form = { ...node({ childNodes: [text("PX-5520-17")] }), assignedNodes: {} };
  assert.deepEqual(textsInBox(lookIn(node({ childNodes: [form] })), ["textbox"]), ["PX-5520-17"]);
});

void test("a list is such a box where its page lets a person write in it, also once it is locked", () => {
  const childNodes = [text("Leeds")];
  assert.deepEqual(textsInBox(lookIn(node({ childNodes })), ["combobox"]), []);
  for (const more of [{ isContentEditable: true }, { getAttribute: () => "false" }])
    assert.deepEqual(textsInBox(lookIn(node({ childNodes, ...more })), ["combobox"]), ["Leeds"]);
  assert.deepEqual(textsInBox(lookIn(node({ childNodes })), ["combobox"], 1), ["Leeds"]);
});

void test("an input is told by its name, whatever it holds", () => {
  const input = node({ nodeName: "input", childNodes: [text("PX-5520-17")] });
  assert.deepEqual(textsInBox(lookIn(input), ["textbox"]), []);
});

void test("any part of what stands in a box counts in a name", () => {
  const texts = ["PX-5520-17", "Mill Lane"];
  for (const name of [
    "Passport number PX-5520-17",
    "Passport PX552017",
    "Ends in 17",
    "Number 552",
    "No. 552017",
    "By the mill",
  ])
    assert.equal(standsIn(name, texts), true, name);
  for (const name of ["Passport number", "Step 3", "", "Miller"])
    assert.equal(standsIn(name, texts), false, name);
});
