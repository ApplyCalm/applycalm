// The site a confirmed card lets the agent fill and open: its host, its port and its scheme (§4.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { onConfirmedSite, siteOf } from "../../src/guard/site.ts";

const CARD = "https://apply.orchard-lane.example/jobs/12/apply";

void test("a page's site is its scheme, its host without an end dot and a port not its scheme's own", () => {
  assert.equal(
    siteOf("https://Apply.Orchard-Lane.example./x?y#z"),
    "https://apply.orchard-lane.example",
  );
  assert.equal(
    siteOf("https://apply.orchard-lane.example:443/x"),
    "https://apply.orchard-lane.example",
  );
  assert.equal(
    siteOf("http://apply.orchard-lane.example:80/x"),
    "http://apply.orchard-lane.example",
  );
  assert.equal(
    siteOf("https://apply.orchard-lane.example:8443/x"),
    "https://apply.orchard-lane.example:8443",
  );
  assert.equal(siteOf("http://127.0.0.1:4173/form"), "http://127.0.0.1:4173");
});

void test("a page that is no web page has no site, though its address names one", () => {
  for (const address of [
    "about:blank",
    "data:text/html,<form></form>",
    "blob:https://apply.orchard-lane.example/7f3c",
    "file:///tmp/form.html",
    "not an address",
    "",
  ])
    assert.equal(siteOf(address), undefined, address);
});

void test("a page is on a confirmed site when its host, its port and its scheme are the card's", () => {
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example/jobs/12/apply", [CARD]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example/other?step=2", [CARD]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example./x", [CARD]), true);
  assert.equal(onConfirmedSite("https://APPLY.orchard-lane.example:443/x", [CARD]), true);
});

void test("the same host on another port or over plain http is another site", () => {
  for (const page of [
    "https://apply.orchard-lane.example:8443/jobs/12/apply",
    "http://apply.orchard-lane.example/jobs/12/apply",
    "http://apply.orchard-lane.example:443/jobs/12/apply",
    "https://careers.orchard-lane.example/jobs/12/apply",
    "https://orchard-lane.example/jobs/12/apply",
  ])
    assert.equal(onConfirmedSite(page, [CARD]), false, page);
});

// The card shows no scheme, so a form that moves from http to https on the scheme's own port is
// the site the person saw; any other change of scheme or port is not.
void test("an http card's site is also its https site on the scheme's own port, and no other", () => {
  const card = "http://apply.orchard-lane.example/jobs/12/apply";
  assert.equal(onConfirmedSite("http://apply.orchard-lane.example/x", [card]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example/x", [card]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example:8080/x", [card]), false);
  const ported = "http://apply.orchard-lane.example:8080/jobs/12/apply";
  assert.equal(onConfirmedSite("http://apply.orchard-lane.example:8080/x", [ported]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example:8080/x", [ported]), false);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example/x", [ported]), false);
});

void test("a host of a dot alone has no site, and an IPv6 host keeps its brackets and port", () => {
  assert.equal(siteOf("https://./form"), undefined);
  assert.equal(siteOf("https://[::1]:8443/form"), "https://[::1]:8443");
  assert.equal(onConfirmedSite("https://[::1]/x", ["https://[::1]/form"]), true);
  assert.equal(onConfirmedSite("https://[::1]:8443/x", ["https://[::1]/form"]), false);
});

void test("a host written in its own letters is the site of its punycode", () => {
  assert.equal(siteOf("https://bücher.example/form"), "https://xn--bcher-kva.example");
  assert.equal(
    onConfirmedSite("https://xn--bcher-kva.example/x", ["https://bücher.example/form"]),
    true,
  );
});

void test("a name and password before the host leave the site as the host's", () => {
  const page = "https://a:b@apply.orchard-lane.example/x";
  assert.equal(onConfirmedSite(page, [CARD]), true);
  const other = "https://apply.orchard-lane.example@attacker.example/x";
  assert.equal(onConfirmedSite(other, [CARD]), false);
});

void test("an http card with its scheme's own port written is the card without it", () => {
  const card = "http://apply.orchard-lane.example:80/jobs/12/apply";
  assert.equal(onConfirmedSite("http://apply.orchard-lane.example/x", [card]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example/x", [card]), true);
  assert.equal(onConfirmedSite("https://apply.orchard-lane.example:80/x", [card]), false);
});

void test("no page is on the site of a card that is no web page, or of no card", () => {
  assert.equal(onConfirmedSite(CARD, []), false);
  assert.equal(onConfirmedSite("about:blank", ["about:blank"]), false);
  assert.equal(onConfirmedSite(CARD, ["blob:https://apply.orchard-lane.example/7f3c"]), false);
  assert.equal(onConfirmedSite("blob:https://apply.orchard-lane.example/7f3c", [CARD]), false);
});
