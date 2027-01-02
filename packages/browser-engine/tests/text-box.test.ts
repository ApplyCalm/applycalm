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
  const inShadow = { nodeType: 11, childNodes: [node({ childNodes: [text("PX-5520-17")] })] };
  const host = node({ shadowRoot: inShadow, childNodes: [text("Shown in no slot")] });
  assert.deepEqual(textsInBox(lookIn(host), ["textbox"]), ["PX-5520-17"]);
  assert.deepEqual(textsInBox(lookIn(node({ childNodes: [host] })), ["textbox"]), ["PX-5520-17"]);
  const slot = (given: readonly BoxNode[]) =>
    styled("contents", "visible", { assignedNodes: () => given, childNodes: [text("Mill Lane")] });
  const slotted = lookIn(
    node({ shadowRoot: { nodeType: 11, childNodes: [slot([text("PX-5520-17")])] } }),
  );
  assert.deepEqual(textsInBox(slotted, ["textbox"]), ["PX-5520-17"]);
  const kept = lookIn(node({ shadowRoot: { nodeType: 11, childNodes: [slot([])] } }));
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

void test("the caption of a tick box is the page's in a box nobody can write in, and nothing else is", () => {
  const label = (control: unknown, data: string) =>
    node({ nodeName: "LABEL", control, childNodes: [text(data)] });
  const childNodes = [
    label({ type: "checkbox" }, "Savings"),
    label({ type: "radio" }, "Nest"),
    label({ type: "text" }, "Mill"),
    label(null, "Lane"),
    text("Ref 2468"),
  ];
  const own = textsInBox(lookIn(node({ childNodes })), ["textbox"]);
  assert.deepEqual(own, ["Ref 2468", "Lane", "Mill"]);
  for (const more of [{ isContentEditable: true }, { getAttribute: () => "false" }]) {
    const texts = textsInBox(lookIn(node({ childNodes, ...more })), ["textbox"]);
    assert.deepEqual(texts, ["Ref 2468", "Lane", "Mill", "Nest", "Savings"]);
  }
});

const caption = (...childNodes: BoxNode[]): BoxNode =>
  node({ nodeName: "LABEL", control: { type: "radio" }, childNodes });

void test("where a person can write in any part of a box, all that stands in it is theirs", () => {
  const writes: Partial<BoxNode>[] = [
    { isContentEditable: true },
    { matches: (which) => which.startsWith("[contenteditable]") },
  ];
  for (const more of writes) {
    const blank = node({ nodeName: "SPAN", ...more });
    // The page locked the line a person had written "Asthma" in, and gave them another.
    const childNodes = [text("Select..."), caption(text("Asthma")), caption(text("Other"), blank)];
    const look = lookIn(node({ childNodes }));
    assert.deepEqual(textsInBox(look, ["textbox"]), ["Select...", "Other", "Asthma"]);
    assert.deepEqual(textsInBox(look, ["combobox"]), ["Select...", "Other", "Asthma"]);
  }
});

void test("a box with a chosen tick box in it holds something, though its caption is the page's", () => {
  const box = (checked: boolean) => {
    const control = { type: "radio", checked };
    const label = node({ nodeName: "LABEL", control, childNodes: [text("Savings")] });
    return lookIn(node({ childNodes: [label] }));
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

void test("once a person could write in a box, all that stands in it is theirs", () => {
  const locked = lookIn(
    node({ childNodes: [text("Mark"), caption(text("Other"), text("Asthma"))] }),
  );
  assert.equal(locked.isOpen, false);
  assert.deepEqual(textsInBox(locked, ["textbox"]), []);
  assert.deepEqual(textsInBox(locked, ["textbox"], true), ["Mark", "Other", "Asthma"]);
  assert.equal(holdsIn(locked, ["textbox"], true), true);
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
    shadowRoot: { nodeType: 11, childNodes: [button] },
    childNodes: [shown, { ...text("Shown in no slot"), assignedSlot: null }],
  });
  assert.deepEqual(textsInBox(lookIn(box), ["textbox"]), ["PX-5520-17"]);
});

void test("a form in a box whose field has the name of what a part is asked for is read as any part", () => {
  // A form gives its field of that name in place of its own answer.
  const field = { ...node({ nodeName: "INPUT", childNodes: [] }), type: "checkbox" };
  const form = node({ nodeName: "FORM", childNodes: [text("PX-5520-17")] });
  for (const clash of ["assignedNodes", "control", "nodeType", "shadowRoot"]) {
    const look = lookIn(node({ childNodes: [{ ...form, [clash]: field }] }));
    assert.deepEqual(textsInBox(look, ["textbox"]), ["PX-5520-17"], clash);
  }
});

void test("a list is such a box where its page lets a person write in it, also once it is locked", () => {
  const childNodes = [text("Leeds")];
  assert.deepEqual(textsInBox(lookIn(node({ childNodes })), ["combobox"]), []);
  for (const more of [{ isContentEditable: true }, { getAttribute: () => "false" }])
    assert.deepEqual(textsInBox(lookIn(node({ childNodes, ...more })), ["combobox"]), ["Leeds"]);
  assert.deepEqual(textsInBox(lookIn(node({ childNodes })), ["combobox"], true), ["Leeds"]);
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
