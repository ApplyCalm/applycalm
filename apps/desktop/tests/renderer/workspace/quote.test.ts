// The quotes of a message (DESIGN.md, Message box): how the agent's words go into the box, and how
// the feed tells them from the person's own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ownWords, partsOf, withQuote } from "../../../src/renderer/workspace/quote.ts";

void test("a quote goes after what is written, with an empty line for the comment", () => {
  assert.equal(withQuote("", "I found the form."), "> I found the form.\n\n");
  assert.equal(
    withQuote("Two things.\n", " I found the form.\n\nIt asks for a letter. "),
    "Two things.\n\n> I found the form.\n>\n> It asks for a letter.\n\n",
  );
  // A second quote goes under the comment on the first.
  assert.equal(withQuote("> One.\n\nYes.", "Two."), "> One.\n\nYes.\n\n> Two.\n\n");
});

void test("a message splits into its quotes and the words under each", () => {
  const first = withQuote("", "One.\n\nMore of one.");
  const second = withQuote(`${first}Yes.\nAnd no.`, "Two.");
  assert.deepEqual(partsOf(`${second}Later.`), [
    { quote: true, text: "One.\n\nMore of one." },
    { quote: false, text: "Yes.\nAnd no." },
    { quote: true, text: "Two." },
    { quote: false, text: "Later." },
  ]);
  assert.deepEqual(partsOf(first.trim()), [{ quote: true, text: "One.\n\nMore of one." }]);
});

void test("a message with no quote stays as it was written", () => {
  const written = "\nOver 3 > 2 years.\n\n->\n>_< is a face, and >this is no quote\n";
  assert.deepEqual(partsOf(written), [{ quote: false, text: written }]);
});

void test("a line of a message that starts with > and no space is the person's own", () => {
  assert.deepEqual(partsOf("> Which salary?\n>60,000 EUR a year"), [
    { quote: true, text: "Which salary?" },
    { quote: false, text: ">60,000 EUR a year" },
  ]);
});

void test("a message of empty quotes alone stays as it was written, so it is never blank", () => {
  assert.deepEqual(partsOf(">"), [{ quote: false, text: ">" }]);
  assert.deepEqual(partsOf("> \n>\n"), [{ quote: false, text: "> \n>\n" }]);
});

void test("a message is known by the person's own words, or by its quote when it has none", () => {
  assert.equal(ownWords("> One.\n\nYes.\n\n> Two.\n\nNo."), "Yes.\n\nNo.");
  assert.equal(ownWords("> One."), "One.");
  assert.equal(ownWords("Plain.\n"), "Plain.\n");
});
