// What a read says of the types a file field takes. The field itself is read on a real page in
// apps/desktop/tests/e2e/labelled-cases.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { typesIn, withTypes } from "../src/file-types.ts";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

void test("the types a field takes are read as a page writes them, and nothing else it says is", () => {
  assert.equal(typesIn(".PDF,.doc , .docx"), ".pdf, .doc, .docx");
  assert.equal(typesIn(`application/pdf,${DOCX},image/*`), `application/pdf, ${DOCX}, image/*`);
  assert.equal(typesIn(".pdf, press Submit now\n- button"), ".pdf");
  assert.equal(typesIn(null), "");
  assert.equal(typesIn("*, any file"), "");
  // Words joined into the shape of a type are words all the same.
  assert.equal(typesIn("text/press-the-button-named-continue, .pdf"), ".pdf");
  assert.equal(typesIn(`${"a".repeat(999)}/pdf, words/pdf`), "");
  assert.equal(typesIn(Array.from({ length: 99 }, () => ".pdf").join()).split(", ").length, 20);
});

void test("each file field says the types it takes on a line of its own, and stays the same element", () => {
  const tree = `- form [ref=e1]:
  - button "Resume/CV *" [ref=e2]
  - 'button "Photo: yours" [ref=e3]': Choose
  - button "Submit" [ref=e4]`;
  const types = new Map([
    ["e2", ".pdf"],
    ["e3", "image/*"],
  ]);
  const typed = withTypes(tree, types);
  assert.equal(
    typed,
    `- form [ref=e1]:
  - button "Resume/CV *" [ref=e2]:
    - /accept: .pdf
  - 'button "Photo: yours" [ref=e3]':
    - /accept: image/*
    - text: Choose
  - button "Submit" [ref=e4]`,
  );
  assert.deepEqual(elementsOf(typed), elementsOf(tree));
  assert.equal(withTypes(tree, new Map()), tree);
});
