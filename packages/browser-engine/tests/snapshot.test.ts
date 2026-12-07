// Which pages the agent may read (ARCHITECTURE §4.2). The snapshot itself is read on a real tab
// in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { refusalAt } from "../src/snapshot.ts";

void test("a tab with no page from a site has nothing to read", () => {
  for (const address of ["", "about:blank", "data:text/html,<p>hi"])
    assert.equal(refusalAt(address), "no_page", address);
});

void test("a page of any site is read, LinkedIn's and Indeed's as an employer's", () => {
  for (const address of [
    "https://careers.orchard-lane.example/jobs/support",
    "https://www.linkedin.com/jobs/view/1",
    "https://LinkedIn.com./in/someone",
    "https://uk.indeed.com/viewjob?jk=1",
    "http://127.0.0.1:4173/employer",
  ])
    assert.equal(refusalAt(address), undefined, address);
});
