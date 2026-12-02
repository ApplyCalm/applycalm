import assert from "node:assert/strict";
import { test } from "node:test";
import { decideNavigate, type PageLinks } from "../../src/guard/navigate.ts";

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
    "https://orchard-lane.example:4711/",
    "http://orchard-lane.example:8080/",
    "file:///etc/passwd",
    "orchard-lane.example",
  ])
    assert.equal(home(address), "not_a_home_address", address);
});

void test("a restricted site is refused, however the agent reaches it", () => {
  assert.equal(
    opens(decideNavigate({ kind: "snapshot-link", ref: "e5" }, PAGE)),
    "restricted_site",
  );
  for (const address of [
    "https://linkedin.com",
    "https://uk.indeed.com/",
    "https://WWW.LinkedIn.com/",
    "https://www.linkedin.com.:443/",
  ])
    assert.equal(
      opens(decideNavigate({ kind: "site-home", address }, PAGE)),
      "restricted_site",
      address,
    );
  const onIndeed = { ...PAGE, jobLink: "https://www.indeed.com/viewjob?jk=1" };
  assert.equal(opens(decideNavigate({ kind: "job-link" }, onIndeed)), "restricted_site");
});

void test("a site whose name only ends like a restricted one is not restricted", () => {
  const named = { ...PAGE, namedHosts: ["notlinkedin.com"] };
  assert.equal(
    opens(decideNavigate({ kind: "site-home", address: "https://notlinkedin.com/" }, named)),
    "https://notlinkedin.com/",
  );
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
