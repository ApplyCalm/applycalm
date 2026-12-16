// Which pages the agent may read (ARCHITECTURE §4.2). The snapshot itself is read on a real tab
// in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { checkedPage, lookupRefusal, readRefusal, readWithin, refusalAt } from "../src/snapshot.ts";

const changed = () => true;
const same = () => false;

void test("a changed frame cannot erase a refusal on the same site", async () => {
  const time = { over: false, checking: false };
  const refusal = lookupRefusal([], Promise.resolve("ERR_NAME_NOT_RESOLVED"), same);
  assert.equal(await checkedPage(refusal, time, changed, same), "not_public");
  assert.equal(await checkedPage(refusal, time, changed, changed), "retry");
  assert.equal(await checkedPage(Promise.resolve(undefined), time, changed, same), "retry");
  assert.equal(await checkedPage(Promise.resolve("host_not_found"), time, changed, same), "retry");
});

void test("a read that expires during DNS refuses the unchecked page even if DNS answers during cleanup", async () => {
  const pending = Promise.withResolvers<string>();
  const lookup = lookupRefusal([], pending.promise, same);
  const result = await readWithin(
    1,
    async (time) => {
      await checkedPage(lookup, time, same, same);
      return undefined;
    },
    async () => {
      pending.resolve("ERR_NAME_NOT_RESOLVED");
      await lookup;
    },
  );
  assert.deepEqual(result, { refused: "not_public" });
});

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

void test("a failed name lookup at load time leaves a dead link unless a later check refuses the site or a frame", () => {
  // A page on the public web, with every frame on it, is read.
  assert.equal(readRefusal(false, true, false), undefined);
  // A page or a frame of it off the public web gives nothing.
  assert.equal(readRefusal(true, true, false), "not_public");
  assert.equal(readRefusal(false, false, false), "not_public");
  // A load that failed at a name no lookup finds shows Chromium's page for it: a dead link.
  assert.equal(readRefusal(false, "ERR_NAME_NOT_RESOLVED", true), "host_not_found");
  // A later lookup can succeed while Chromium still shows the failed load.
  assert.equal(readRefusal(false, true, true), "host_not_found");
  assert.equal(readRefusal(true, true, true), "not_public");
  assert.equal(readRefusal(false, false, true), "not_public");
  // A page that loaded from a host no lookup finds came by another way, as through a proxy.
  assert.equal(readRefusal(false, "ERR_NAME_NOT_RESOLVED", false), "not_public");
  // Offline, or with no answer from the name server, ApplyCalm could not check where the host is.
  for (const failed of ["ERR_INTERNET_DISCONNECTED", "ERR_NAME_RESOLUTION_FAILED", "ERR_TIMED_OUT"])
    assert.equal(readRefusal(false, failed, true), "not_public", failed);
});

void test("a known refusal ends the read while another lookup is pending", async () => {
  const pending = Promise.withResolvers<boolean>();
  const off = Promise.resolve(false);
  const failed = Promise.resolve("ERR_NAME_NOT_RESOLVED");
  const still = pending.promise;
  const reads = [
    lookupRefusal([still, off], Promise.resolve(true), () => false),
    lookupRefusal([off], still, () => false),
    lookupRefusal([still], failed, () => false),
    lookupRefusal([still], off, () => true),
  ];
  try {
    for (const read of reads) assert.equal(await Promise.race([read, nextTurn()]), "not_public");
  } finally {
    pending.resolve(true);
    await Promise.all(reads);
  }
});

void test("a dead link waits for every frame before the agent may continue", async () => {
  const frame = Promise.withResolvers<boolean>();
  const failed = Promise.resolve("ERR_NAME_NOT_RESOLVED");
  const read = lookupRefusal([frame.promise], failed, () => true);
  assert.equal(await Promise.race([read, nextTurn("pending")]), "pending");
  frame.resolve(false);
  assert.equal(await read, "not_public");
});
