// Text of a site in a terminal: no control code gets through, and Arabic beside English stays whole.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asJson, inLine } from "../../../src/main/command/plain.ts";

const code = (point: number) => String.fromCodePoint(point);
const [ESC, CSI, OVERRIDE] = [code(0x1b), code(0x9b), code(0x202e)];
const isolated = (text: string) => `${code(0x2068)}${text}${code(0x2069)}`;

void test("a name from a site moves no cursor and reverses no text", () => {
  assert.equal(
    inLine(`Orchard${ESC}[2J\r\n Lane${CSI}31m ${OVERRIDE}Ltd`, "en"),
    "Orchard [2J Lane 31m Ltd",
  );
  assert.equal(inLine("a".repeat(500), "en").length, 200);
});

void test("only a text that reads the other way is set apart", () => {
  assert.equal(inLine("Orchard Lane", "en"), "Orchard Lane");
  assert.equal(inLine("مخبز البستان", "ar"), "مخبز البستان");
  assert.equal(inLine("مخبز البستان", "en"), isolated("مخبز البستان"));
  assert.equal(inLine("Orchard Lane", "ar"), isolated("Orchard Lane"));
});

void test("data for a program holds the same text with nothing a terminal acts on", () => {
  const value = { company: `Orchard${ESC}${CSI}${OVERRIDE}Lane`, role: "خبّاز" };
  const written = asJson(value);
  assert.deepEqual(JSON.parse(written), value);
  assert.doesNotMatch(written.replaceAll("\n", ""), /[\p{Cc}\p{Bidi_Control}]/u);
  assert.match(written, /خبّاز/);
});
