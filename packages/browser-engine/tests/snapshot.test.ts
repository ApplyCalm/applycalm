// Which pages the agent may read (ARCHITECTURE §4.2). The snapshot itself is read on a real tab
// in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readRefusal, refusalAt } from "../src/snapshot.ts";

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

void test("only a host no lookup finds, at the tab's failed load, is a dead link, and any other failed lookup ends the read as off the public web", () => {
  // A page on the public web, with every frame on it, is read.
  assert.equal(readRefusal(false, true, false), undefined);
  // A page or a frame of it off the public web gives nothing.
  assert.equal(readRefusal(true, true, false), "not_public");
  assert.equal(readRefusal(false, false, false), "not_public");
  // A load that failed at a name no lookup finds shows Chromium's page for it: a dead link.
  assert.equal(readRefusal(false, "ERR_NAME_NOT_RESOLVED", true), "host_not_found");
  // A page that loaded from a host no lookup finds came by another way, as through a proxy.
  assert.equal(readRefusal(false, "ERR_NAME_NOT_RESOLVED", false), "not_public");
  // Offline, or with no answer from the name server, ApplyCalm could not check where the host is.
  for (const failed of ["ERR_INTERNET_DISCONNECTED", "ERR_NAME_RESOLUTION_FAILED", "ERR_TIMED_OUT"])
    assert.equal(readRefusal(false, failed, true), "not_public", failed);
});
