// What stands in a box the page builds itself, and whether a name may hold a part of it (ARCHITECTURE
// §4.4). What a real page does with one is tested in marks.e2e.ts of the desktop app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type BoxNode, lookIn, standsIn, textsInBox } from "../src/text-box.ts";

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

void test("a list is such a box where its page lets a person write in it, also once it is locked", () => {
  const childNodes = [text("Leeds")];
  assert.deepEqual(textsInBox(lookIn(node({ childNodes })), ["combobox"]), []);
  for (const more of [{ isContentEditable: true }, { getAttribute: () => "false" }])
    assert.deepEqual(textsInBox(lookIn(node({ childNodes, ...more })), ["combobox"]), ["Leeds"]);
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
