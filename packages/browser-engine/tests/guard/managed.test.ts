// The sites an organisation's settings file keeps the agent off (ARCHITECTURE §4.4): the guard
// refuses each move and act there, and the reader gives nothing of such a page.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";
import { keepOffSites, keptOff } from "../../src/guard/managed.ts";
import { decideNavigate, type PageLinks, type Target } from "../../src/guard/navigate.ts";
import { refusalAt } from "../../src/snapshot.ts";

// Made-up addresses only (AGENTS.md, rule 8).
const BOARD = "job-board.example";
const FORM = "https://apply.orchard-lane.example/jobs/12/apply";

afterEach(() => keepOffSites([]));

void test("a site stands for its own host and every host under it, on any port and scheme", () => {
  keepOffSites([BOARD]);
  for (const address of [
    `https://${BOARD}/jobs/12`,
    `http://${BOARD}:8080/`,
    `https://www.${BOARD}/`,
    `https://eg.jobs.${BOARD}/12?from=mail`,
    `https://WWW.Job-Board.Example./`,
    `blob:https://www.${BOARD}/5f0c`,
  ])
    assert.equal(keptOff(address), true, address);
});

void test("another host whose name only holds the site's is not kept off", () => {
  keepOffSites([BOARD]);
  for (const address of [
    `https://not${BOARD}/`,
    `https://${BOARD}.orchard-lane.example/`,
    `https://orchard-lane.example/${BOARD}`,
    `https://orchard-lane.example/?to=https://${BOARD}/`,
    "about:blank",
    "",
    "no address",
  ])
    assert.equal(keptOff(address), false, address);
});

void test("with no policy the agent is kept off no site", () => {
  assert.equal(keptOff(`https://${BOARD}/`), false);
});

const links = (filling?: PageLinks["filling"]): PageLinks => ({
  jobLink: `https://www.${BOARD}/jobs/12`,
  links: new Map([
    ["e4", `https://${BOARD}/companies/orchard-lane`],
    ["e5", "https://orchard-lane.example/careers"],
  ]),
  namedHosts: [],
  ...(filling === undefined ? {} : { filling }),
});
const opens = (target: Target, page: PageLinks) => {
  const decision = decideNavigate(target, page);
  return decision.verdict === "allow" ? decision.address : decision.reason;
};

void test("no target leads the agent to such a site, also the person's own link and a form they confirmed", () => {
  keepOffSites([BOARD]);
  const form = `https://${BOARD}/apply/12`;
  for (const target of [
    { kind: "job-link" },
    { kind: "snapshot-link", ref: "e4" },
    { kind: "site-home", address: `https://${BOARD}` },
  ] as const)
    assert.equal(opens(target, links()), "managed_site", target.kind);
  const filling = { sites: [form], form };
  assert.equal(opens({ kind: "confirmed-form" }, links(filling)), "managed_site");
  assert.equal(
    opens({ kind: "snapshot-link", ref: "e5" }, links()),
    "https://orchard-lane.example/careers",
  );
});

const FIELD: Element = {
  role: "textbox",
  name: "First name",
  tag: "input",
  type: "text",
  inForm: true,
};
const NEXT: Element = { role: "button", name: "Next", tag: "button", type: "button", inForm: true };
const acts = (act: Act, element: Element | undefined, page: string) => {
  const context: ActContext = {
    page,
    confirmedSites: [page],
    playbook: undefined,
    applicationFolder: "/made-up/application",
  };
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : decision.reason;
};

void test("the agent acts on nothing of such a page or frame, though the person confirmed its site", () => {
  keepOffSites([BOARD]);
  const there = `https://forms.${BOARD}/12`;
  const typed = { kind: "type", ref: "e1", text: "Rana" } as const;
  assert.equal(acts(typed, FIELD, there), "managed_site");
  assert.equal(acts({ kind: "click", ref: "e2" }, NEXT, there), "managed_site");
  assert.equal(acts({ kind: "scroll", direction: "down" }, undefined, there), "managed_site");
  assert.equal(acts(typed, FIELD, FORM), "allow");
});

void test("a read gives nothing of such a page", () => {
  keepOffSites([BOARD]);
  assert.equal(refusalAt(`https://www.${BOARD}/jobs/12`), "managed_site");
  assert.equal(refusalAt(FORM), undefined);
  assert.equal(refusalAt("about:blank"), "no_page");
});
