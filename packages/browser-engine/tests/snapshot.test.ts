// Which pages the agent may read (ARCHITECTURE §4.4, layer 5). The snapshot itself is read on a
// real tab in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RESTRICTED_FRAME, refusalAt, withoutRestrictedFrames } from "../src/snapshot.ts";

void test("a page on a restricted site, however its address is written, is not read", () => {
  for (const address of [
    "https://www.linkedin.com/jobs/view/1",
    "https://LinkedIn.com./in/someone",
    "https://uk.indeed.com/viewjob?jk=1",
  ])
    assert.equal(refusalAt(address), "restricted_site", address);
});

void test("a tab with no page from a site has nothing to read", () => {
  for (const address of ["", "about:blank", "data:text/html,<p>hi"])
    assert.equal(refusalAt(address), "no_page", address);
});

void test("an employer's page, and a site whose name only looks like a restricted one, are read", () => {
  for (const address of [
    "https://careers.orchard-lane.example/jobs/support",
    "https://notlinkedin.com/jobs",
    "http://127.0.0.1:4173/employer",
  ])
    assert.equal(refusalAt(address), undefined, address);
});

// A made-up page with a board's form in one frame and a restricted site's widget in another.
const TREE = [
  "- generic [ref=e1]:",
  '  - heading "Careers at Orchard Lane" [level=1] [ref=e2]',
  "  - iframe [ref=e3]:",
  '    - textbox "First name" [ref=f1e1]',
  "    - iframe [ref=f1e2]:",
  "      - paragraph [ref=f3e1]: Signed in as someone",
  '    - button "Submit application" [ref=f1e3]',
  "  - iframe [ref=e4]:",
  '    - button "Apply with LinkedIn" [ref=f2e1]',
  "  - paragraph [ref=e5]: We reply within a week.",
].join("\n");
const SITES: Readonly<Record<string, string>> = {
  e3: "job-boards.greenhouse.example",
  f1e2: "www.linkedin.com",
  e4: "platform.linkedin.com",
};

void test("a frame from a restricted site is left out of the tree, with all it holds", async () => {
  const asked: string[] = [];
  const tree = await withoutRestrictedFrames(TREE, (ref) => {
    asked.push(ref);
    return Promise.resolve(SITES[ref] ?? "");
  });
  assert.deepEqual(asked, ["e3", "f1e2", "e4"]);
  assert.equal(
    tree,
    [
      "- generic [ref=e1]:",
      '  - heading "Careers at Orchard Lane" [level=1] [ref=e2]',
      "  - iframe [ref=e3]:",
      '    - textbox "First name" [ref=f1e1]',
      `    - ${RESTRICTED_FRAME}`,
      '    - button "Submit application" [ref=f1e3]',
      `  - ${RESTRICTED_FRAME}`,
      "  - paragraph [ref=e5]: We reply within a week.",
    ].join("\n"),
  );
});

void test("text that only looks like a frame's line is not taken for one", async () => {
  const tree = '- heading "- iframe [ref=e9]:" [level=2] [ref=e1]\n- paragraph [ref=e2]: hi';
  assert.equal(
    await withoutRestrictedFrames(tree, () => Promise.resolve("www.linkedin.com")),
    tree,
  );
});

/** The sites of SITES, with the widget's frame gone. */
const widgetGone = (ref: string) => Promise.resolve(ref === "e4" ? undefined : SITES[ref]);

void test("a frame whose site cannot be found fails the read, and nothing of the tree is given", async () => {
  assert.equal(await withoutRestrictedFrames(TREE, widgetGone), undefined);
});
