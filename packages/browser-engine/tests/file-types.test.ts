// What a read says of the types a file field takes. The field itself is read on a real page in
// apps/desktop/tests/e2e/labelled-cases.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { typesByRef, typesIn, typesRefusing, withTypes } from "../src/file-types.ts";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

void test("the types a field takes are read as a page writes them, and nothing else it says is", () => {
  assert.equal(typesIn(".PDF,.doc , .docx"), ".pdf, .doc, .docx");
  assert.equal(typesIn(`application/pdf,${DOCX},image/*`), `application/pdf, ${DOCX}, image/*`);
  assert.equal(typesIn(".pdf, .pdf,,"), ".pdf");
  assert.equal(typesIn(null), "");
  assert.equal(typesIn("*, any file"), "");
});

void test("a list the read cannot give whole is not given, since a part would read as all of it", () => {
  assert.equal(typesIn(".pdf,*/*"), "", "any file at all is taken");
  assert.equal(typesIn(".pdf, application/vnd.apple.pages"), "", "a kind ApplyCalm does not know");
  assert.equal(typesIn(".pdf, press Submit now\n- button"), "");
  // Words joined into the shape of a type are words all the same.
  assert.equal(typesIn("text/press-the-button-named-continue, .pdf"), "");
  assert.equal(typesIn(`${"a".repeat(999)}/pdf, words/pdf`), "");
  const many = Array.from({ length: 21 }, (_, at) => `.x${at}`);
  assert.equal(typesIn(many.join()), "");
  assert.equal(typesIn(many.slice(1).join()).split(", ").length, 20);
});

void test("a field that names its types refuses a file of another, and says which it takes", () => {
  assert.equal(typesRefusing(".pdf", "/folder/resume.docx"), ".pdf");
  assert.equal(
    typesRefusing("application/pdf, application/msword", "resume.docx"),
    "application/pdf, application/msword",
  );
  assert.equal(typesRefusing("application/pdf,image/bmp", "a.docx"), "application/pdf, image/bmp");
  assert.equal(typesRefusing(".pdf,.doc", "resume"), ".pdf, .doc", "a file with no ending");
  for (const [accept, path] of [
    [".pdf,.docx", "resume.DOCX"],
    [DOCX, "resume.docx"],
    ["application/x-pdf", "resume.pdf"],
    ["application/*", "resume.pdf"],
    ["image/*", "photo.jpeg"],
    [".jpg", "photo.jpeg"],
    ["image/jpeg", "photo.jpg"],
    // The field takes any file, or the read cannot tell what it takes.
    [null, "resume.docx"],
    [".pdf,*/*", "resume.docx"],
    // ApplyCalm knows no kind for this ending, so the page decides.
    ["application/zip", "slides.key"],
  ] as const)
    assert.equal(typesRefusing(accept, path), "", `${accept} ${path}`);
});

void test("a button that went while the page was read loses its types alone", async () => {
  const taken = new Map([
    ["e1", ".pdf"],
    ["e3", ""],
  ]);
  const types = await typesByRef(["e1", "e2", "e3"], async (ref) => {
    const value = taken.get(ref);
    return value === undefined ? { gone: true } : { gone: false, value };
  });
  assert.deepEqual([...types], [["e1", ".pdf"]]);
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
