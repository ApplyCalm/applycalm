import assert from "node:assert/strict";
import { test } from "node:test";
import { decideNavigate, type PageLinks, type Target } from "../../src/guard/navigate.ts";

// Made-up addresses only (AGENTS.md, rule 8).
const PAGE: PageLinks = {
  jobLink: "https://jobs.example.com/orchard-lane/123",
  links: new Map([
    ["e4", "https://orchard-lane.example/careers"],
    ["e5", "https://www.linkedin.com/company/orchard-lane"],
    ["e6", "javascript:alert(1)"],
  ]),
  namedHosts: ["apply.kestrel-maps.example"],
};

const opens = (decision: ReturnType<typeof decideNavigate>) =>
  decision.verdict === "allow" ? decision.address : decision.reason;
const home = (address: string) => opens(decideNavigate({ kind: "site-home", address }, PAGE));

void test("the agent may open the job link the person gave", () => {
  assert.equal(opens(decideNavigate({ kind: "job-link" }, PAGE)), PAGE.jobLink);
});

void test("the agent may follow a link of the current snapshot, by its reference", () => {
  assert.equal(
    opens(decideNavigate({ kind: "snapshot-link", ref: "e4" }, PAGE)),
    "https://orchard-lane.example/careers",
  );
  assert.equal(opens(decideNavigate({ kind: "snapshot-link", ref: "e99" }, PAGE)), "unknown_link");
});

void test("a link that is not a web address is refused", () => {
  assert.equal(opens(decideNavigate({ kind: "snapshot-link", ref: "e6" }, PAGE)), "not_web");
});

void test("a site's home address opens, and an address with a path, a query or a sign-in does not", () => {
  assert.equal(home("https://orchard-lane.example"), "https://orchard-lane.example/");
  assert.equal(home("http://orchard-lane.example/"), "http://orchard-lane.example/");
  for (const address of [
    "https://orchard-lane.example/careers",
    "https://orchard-lane.example/?name=Rana",
    "https://orchard-lane.example/#rana@example.com",
    "https://rana:secret@orchard-lane.example/",
    "https://rana@orchard-lane.example/",
    "https://:secret@orchard-lane.example/",
    "https://orchard-lane.example:4711/",
    "http://orchard-lane.example:8080/",
    "file:///etc/passwd",
    "orchard-lane.example",
  ])
    assert.equal(home(address), "not_a_home_address", address);
});

void test("LinkedIn and Indeed open as any other site, by the same three ways", () => {
  assert.equal(
    opens(decideNavigate({ kind: "snapshot-link", ref: "e5" }, PAGE)),
    "https://www.linkedin.com/company/orchard-lane",
  );
  const onIndeed = { ...PAGE, jobLink: "https://www.indeed.com/viewjob?jk=1" };
  assert.equal(opens(decideNavigate({ kind: "job-link" }, onIndeed)), onIndeed.jobLink);
  // A link of the read names LinkedIn's host, and nothing names Indeed's.
  assert.equal(home("https://linkedin.com"), "https://linkedin.com/");
  assert.equal(home("https://uk.indeed.com/"), "unnamed_host");
});

void test("a home address opens only on a host the application has already named", () => {
  // The job link's host, a host of the current snapshot, one named earlier, and a site above each.
  for (const address of [
    "https://jobs.example.com/",
    "https://example.com/",
    "https://orchard-lane.example/",
    "https://apply.kestrel-maps.example/",
    "https://kestrel-maps.example/",
  ])
    assert.equal(home(address), address, address);
  // A host the agent made up could carry profile data out in the lookup of its name.
  for (const address of [
    "https://rana-example-com.attacker.example/",
    "https://attacker.example/",
    "https://www.orchard-lane.example/",
    "https://lane.example/",
    "https://orchard-lane.example.attacker.example/",
  ])
    assert.equal(home(address), "unnamed_host", address);
});

// While it fills, the agent holds the profile, so the tab opens the job link and pages on the sites
// the person confirmed, the confirmed form among them, matched exactly, and no other (Questions 60).
void test("while the agent fills, the tab opens the job link and pages on a confirmed host only", () => {
  const filling: PageLinks = {
    ...PAGE,
    links: new Map([
      ...PAGE.links,
      ["e7", "https://careers.orchard-lane.example/apply"],
      ["e8", "https://orchard-lane.example./apply"],
    ]),
    filling: {
      sites: ["https://orchard-lane.example/apply"],
      form: "https://orchard-lane.example/apply",
    },
  };
  const go = (target: Target) => opens(decideNavigate(target, filling));
  assert.equal(go({ kind: "job-link" }), PAGE.jobLink);
  assert.equal(go({ kind: "snapshot-link", ref: "e4" }), "https://orchard-lane.example/careers");
  assert.equal(go({ kind: "snapshot-link", ref: "e8" }), "https://orchard-lane.example./apply");
  const confirmedHome: Target = { kind: "site-home", address: "https://orchard-lane.example" };
  assert.equal(go(confirmedHome), "https://orchard-lane.example/");
  const elsewhere: readonly Target[] = [
    { kind: "snapshot-link", ref: "e5" },
    { kind: "snapshot-link", ref: "e7" },
    { kind: "site-home", address: "https://apply.kestrel-maps.example" },
    { kind: "site-home", address: "https://jobs.example.com" },
  ];
  for (const target of elsewhere)
    assert.equal(go(target), "unconfirmed_host", JSON.stringify(target));
});

// The council on fill-stays-on-site: the way from the job link to the form may cross a host the
// person did not confirm, and no page may have named the confirmed host since the app started.
const FILLING: PageLinks = {
  jobLink: "https://jobs.example.com/orchard-lane/123",
  links: new Map(),
  namedHosts: [],
  filling: {
    sites: ["https://apply.orchard-lane.example/jobs/123/apply"],
    form: "https://apply.orchard-lane.example/jobs/123/apply",
  },
};

void test("while the agent fills, the form the person confirmed opens by its own target", () => {
  const go = (target: Target) => opens(decideNavigate(target, FILLING));
  assert.equal(go({ kind: "confirmed-form" }), "https://apply.orchard-lane.example/jobs/123/apply");
  // The job link is on a host the person did not confirm, and it still opens.
  assert.equal(go({ kind: "job-link" }), FILLING.jobLink);
});

void test("the confirmed form opens only while the agent fills, on a host the person still confirms", () => {
  assert.equal(opens(decideNavigate({ kind: "confirmed-form" }, PAGE)), "not_filling");
  const revoked: PageLinks = {
    ...FILLING,
    filling: { sites: [], form: "https://apply.orchard-lane.example/jobs/123/apply" },
  };
  assert.equal(opens(decideNavigate({ kind: "confirmed-form" }, revoked)), "form_taken_back");
});

// The council on fill-goes-on: once the person took the form's site back, nothing can fill it, so
// every move the fill is refused says so, and not only a move to the form itself. A fill turn keeps
// the form it started on while it reads the sites afresh, so another host may still be held.
void test("once the person took the form's site back, every refused move says the form was taken back", () => {
  const links = new Map([["e1", "https://jobs.example.com/orchard-lane/openings"]]);
  const revoked: PageLinks = {
    ...FILLING,
    links,
    filling: {
      sites: ["https://careers.kestrel-maps.example/apply"],
      form: "https://apply.orchard-lane.example/jobs/123/apply",
    },
  };
  const go = (target: Target) => opens(decideNavigate(target, revoked));
  assert.equal(go({ kind: "snapshot-link", ref: "e1" }), "form_taken_back");
  assert.equal(go({ kind: "site-home", address: "https://attacker.example" }), "form_taken_back");
  assert.equal(go({ kind: "confirmed-form" }), "form_taken_back");
  // The job link and a site the person still confirms open as before.
  assert.equal(go({ kind: "job-link" }), FILLING.jobLink);
  const kept: Target = { kind: "site-home", address: "https://careers.kestrel-maps.example" };
  assert.equal(go(kept), "https://careers.kestrel-maps.example/");
  const confirmed: PageLinks = { ...FILLING, links };
  assert.equal(
    opens(decideNavigate({ kind: "snapshot-link", ref: "e1" }, confirmed)),
    "unconfirmed_host",
  );
});

const homeWhileFilling = (address: string) =>
  opens(decideNavigate({ kind: "site-home", address }, FILLING));

void test("while the agent fills, a site's home opens on a confirmed host that no page named, and on no other", () => {
  assert.equal(
    homeWhileFilling("https://apply.orchard-lane.example"),
    "https://apply.orchard-lane.example/",
  );
  // Refused as off the site, so the agent hands over, and not as a host to find a link to.
  assert.equal(homeWhileFilling("https://attacker.example"), "unconfirmed_host");
  assert.equal(homeWhileFilling("http://apply.orchard-lane.example"), "unconfirmed_host");
});

void test("while the agent fills, a link to the confirmed host on another port or over plain http is refused", () => {
  const links = new Map([
    ["e1", "https://apply.orchard-lane.example:8443/jobs/123/apply"],
    ["e2", "http://apply.orchard-lane.example/jobs/123/apply"],
    ["e3", "https://apply.orchard-lane.example:443/jobs/123/apply?step=2"],
  ]);
  const go = (ref: string) =>
    opens(decideNavigate({ kind: "snapshot-link", ref }, { ...FILLING, links }));
  assert.equal(go("e1"), "unconfirmed_host");
  assert.equal(go("e2"), "unconfirmed_host");
  assert.equal(go("e3"), "https://apply.orchard-lane.example/jobs/123/apply?step=2");
});
