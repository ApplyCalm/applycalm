// Whether the live page asks the site card's question itself. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { siteHere } from "../../src/live/site-here.ts";

const SITE = {
  domain: "jobs.orchard.example",
  address: "https://jobs.orchard.example/garden-planner/apply",
  asked: "2026-12-27T08:00:00.000Z",
};
const PICTURE = { tab: 5, number: 1, document: 1, width: 390, height: 700, jpeg: new Uint8Array() };
const BAR = { tab: 5, canGoBack: false, canGoForward: false, loading: false };
/** The live page with a picture of the page at `address`. */
const at = (address: string) => ({
  tab: { id: 5, application: "7", title: "Careers", address },
  drawn: { key: 1, picture: { type: "picture", ...PICTURE } as const },
  bar: BAR,
});

void test("the live page asks whose site it is while it shows a page of that site", () => {
  assert.equal(siteHere(SITE, at(SITE.address)), SITE);
  // A site can lead on to another of its own pages, or answer at a port.
  assert.equal(siteHere(SITE, at("https://Jobs.Orchard.example:8443/welcome")), SITE);
});

void test("it does not ask about a site the person cannot see there", () => {
  assert.equal(siteHere(SITE, at("https://orchard.example/careers")), undefined);
  assert.equal(siteHere(SITE, at("https://jobs.orchard.example.elsewhere.example/")), undefined);
  assert.equal(siteHere(SITE, at("https://jobs.orchard.example@elsewhere.example/")), undefined);
  assert.equal(siteHere(SITE, { ...at(SITE.address), tab: undefined }), undefined);
  assert.equal(siteHere(null, at(SITE.address)), undefined);
});

void test("a site with something to read first is answered on its card alone", () => {
  for (const kind of [
    { board: true },
    { portal: true },
    { framed: true },
    { ashby: true },
  ] as const)
    assert.equal(siteHere({ ...SITE, ...kind }, at(SITE.address)), undefined);
});

void test("nobody is asked about a page before they saw it, or that did not open", () => {
  const here = at(SITE.address);
  assert.equal(siteHere(SITE, { ...here, drawn: undefined }), undefined);
  assert.equal(siteHere(SITE, { ...here, bar: { ...BAR, failed: "ERR_FAILED" } }), undefined);
  assert.equal(siteHere(SITE, { ...here, bar: { ...BAR, crashed: true } }), undefined);
  assert.equal(siteHere(SITE, { ...here, bar: undefined }), SITE);
});
