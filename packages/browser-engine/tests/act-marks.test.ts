// Which pages an act of the agent's may reach (ARCHITECTURE §4.4): only there does it end the
// person's press. Real tabs, their openers and their sites are tested in apps/desktop/tests/e2e.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actMarks, type Acted } from "../src/act-marks.ts";

const pair = (...names: readonly string[]) => names.toSorted().join("-");

/** Pages by name, with the pairs whose scripts reach each other, and those that cannot be read. */
function pages() {
  const all = ["form", "between", "agents", "other"].map((name) => ({ name }));
  const pairs = new Set<string>();
  const unread = new Set<string>();
  const failing = new Set<string>();
  const domains = new Map<string, string>();
  const frames = new Map<string, readonly string[]>();
  const named = (name: string) => {
    const page = all.find((one) => one.name === name);
    assert.ok(page);
    return page;
  };
  const domainsOf = ({ name }: { readonly name: string }, acted: Acted) => {
    const main = domains.get(name);
    const inside = (frames.get(name) ?? []).filter(acted);
    return main === undefined ? inside : [main, ...inside];
  };
  type Named = { readonly name: string };
  const holding = (domain: string) =>
    all.filter((each) => domainsOf(each, () => true).includes(domain));
  const linked = (one: Named, other: Named, acted: Acted) =>
    pairs.has(pair(one.name, other.name)) ||
    domainsOf(one, acted).some((domain) => domainsOf(other, acted).includes(domain));
  const groupOf = (page: Named, acted: Acted) => {
    if (failing.has(page.name)) throw new Error("The frame is gone");
    if (unread.has(page.name)) return undefined;
    const group = new Set([page]);
    for (const from of group)
      for (const each of all) if (linked(from, each, acted)) group.add(each);
    return [...group];
  };
  const marks = actMarks({ domainsOf, groupOf, holding });
  return {
    marks,
    form: named("form"),
    between: named("between"),
    agents: named("agents"),
    links: (one: string, other: string) => void pairs.add(pair(one, other)),
    cuts: (one: string, other: string) => void pairs.delete(pair(one, other)),
    goes: (name: string) => void unread.add(name),
    fails: (name: string) => void failing.add(name),
    shows: (name: string, domain: string) => void domains.set(name, domain),
    holds: (name: string, ...inside: readonly string[]) => void frames.set(name, inside),
  };
}

void test("an act on a page that reaches the form's ends a press made before it, and no other does", () => {
  const { marks, form, agents, links } = pages();
  const before = marks.now();
  marks.starts(agents)();
  assert.equal(marks.since(form, before), false);
  assert.equal(marks.since(agents, before), true);
  links("form", "agents");
  const linked = marks.now();
  marks.starts(agents)();
  assert.equal(marks.since(form, linked), true);
  assert.equal(marks.since(form, marks.now()), false, "a press after the act");
});

void test("an act two pages away reaches the form", () => {
  const { marks, form, agents, links } = pages();
  links("form", "between");
  links("between", "agents");
  const before = marks.now();
  const ends = marks.starts(agents);
  assert.equal(marks.runs(form), true);
  ends();
  assert.equal(marks.runs(form), false);
  assert.equal(marks.since(form, before), true);
});

void test("an act runs for the pages it reaches alone", () => {
  const { marks, form, agents, between, links } = pages();
  links("between", "agents");
  const ends = marks.starts(agents);
  assert.deepEqual([form, between, agents].map(marks.runs), [false, true, true]);
  ends();
  assert.deepEqual([form, between, agents].map(marks.runs), [false, false, false]);
});

void test("a page the agent acted on that then comes to reach the form ends the press", () => {
  const { marks, form, agents, links } = pages();
  const before = marks.now();
  marks.starts(agents)();
  links("form", "agents");
  assert.equal(marks.since(form, before), true);
});

void test("so does one whose act began before the press and ended after it", () => {
  const { marks, form, agents, links } = pages();
  const ends = marks.starts(agents);
  const before = marks.now();
  ends();
  links("form", "agents");
  assert.equal(marks.since(form, before), true);
});

void test("so does one that reaches the form while its act still runs", () => {
  const { marks, form, agents, links, cuts } = pages();
  const ends = marks.starts(agents);
  const before = marks.now();
  links("form", "agents");
  marks.changed(agents);
  cuts("form", "agents");
  assert.equal(marks.runs(form), true, "until the act is over");
  assert.equal(marks.since(form, before), true);
  ends();
  assert.equal(marks.runs(form), false);
});

void test("a page that reached the form only between the act and the send ends the press", () => {
  const { marks, form, agents, links, cuts } = pages();
  const before = marks.now();
  marks.starts(agents)();
  links("form", "agents");
  marks.changed(agents);
  cuts("form", "agents");
  assert.equal(marks.since(form, before), true);
});

void test("a page the act passed on through ends the press once that one reaches the form", () => {
  const { marks, form, agents, links, cuts } = pages();
  const before = marks.now();
  links("between", "agents");
  marks.starts(agents)();
  cuts("between", "agents");
  links("form", "between");
  assert.equal(marks.since(form, before), true);
});

void test("an act on a page that cannot be read, or can no more as it ends, counts for every page", () => {
  const { marks, form, agents, goes } = pages();
  const first = marks.now();
  const ends = marks.starts(agents);
  assert.equal(marks.runs(form), false);
  goes("agents");
  assert.equal(marks.runs(form), true);
  ends();
  assert.equal(marks.since(form, first), true);
  const second = marks.now();
  marks.starts(agents)();
  assert.equal(marks.since(form, second), true);
});

void test("a tab that carries the press carries what the agent did to its opener", () => {
  const { marks, form, between, agents } = pages();
  const before = marks.now();
  const ends = marks.starts(agents);
  marks.carries(agents, form);
  assert.equal(marks.runs(form), true);
  ends();
  marks.carries(form, between);
  assert.equal(marks.since(form, before), true);
  assert.equal(marks.since(between, before), true);
});

void test("what no page owns counts an act on any page", () => {
  const { marks, agents } = pages();
  const before = marks.now();
  const ends = marks.starts(agents);
  assert.equal(marks.anywhere(before), true);
  assert.equal(marks.anywhere(marks.now()), true, "one still runs");
  ends();
  assert.equal(marks.anywhere(before), true);
  assert.equal(marks.anywhere(marks.now()), false);
});

void test("a page that an act passed on goes on to others while the act still runs", () => {
  const { marks, form, between, agents, links, cuts } = pages();
  links("between", "agents");
  const ends = marks.starts(agents);
  cuts("between", "agents");
  const before = marks.now();
  links("form", "between");
  marks.changed(between);
  assert.equal(marks.runs(form), true);
  assert.equal(marks.since(form, before), true);
  ends();
  assert.equal(marks.runs(form), false);
});

void test("a tab the agent's page opened during the act ends a press noted beside it", () => {
  const { marks, form, between, agents, links } = pages();
  const ends = marks.starts(agents);
  const before = marks.now();
  marks.carries(agents, between);
  links("form", "between");
  marks.changed(between);
  assert.equal(marks.since(form, before), true, "before the act is over");
  ends();
});

void test("a page that comes to a domain the agent acted on finds what the act left there", () => {
  const { marks, form, agents, shows } = pages();
  const before = marks.now();
  shows("agents", "orchard.example");
  marks.starts(agents)();
  shows("agents", "elsewhere.example");
  assert.equal(marks.since(form, before), false);
  shows("form", "orchard.example");
  assert.equal(marks.since(form, before), true);
  assert.equal(marks.since(form, marks.now()), false, "a press after the act");
});

void test("a page that cannot be read itself counts an act on any page", () => {
  const { marks, form, agents, goes } = pages();
  const before = marks.now();
  const ends = marks.starts(agents);
  goes("form");
  assert.equal(marks.runs(form), true);
  ends();
  assert.deepEqual([marks.runs(form), marks.since(form, before)], [false, true]);
});

void test("an act whose page fails to be read as it ends is over, and counts for every page", () => {
  const { marks, form, agents, fails } = pages();
  const before = marks.now();
  const ends = marks.starts(agents);
  fails("agents");
  assert.throws(ends, /The frame is gone/);
  assert.equal(marks.runs(form), false);
  assert.equal(marks.since(form, before), true);
  assert.throws(() => marks.starts(agents), /The frame is gone/);
  assert.equal(marks.runs(form), false, "one that never began runs for ever nowhere");
});

void test("a page that comes to a domain the act touched and leaves it is reached while the act runs", () => {
  const { marks, form, between, agents, shows } = pages();
  shows("agents", "orchard.example");
  const ends = marks.starts(agents);
  shows("agents", "elsewhere.example");
  marks.changed(agents);
  const before = marks.now();
  shows("form", "orchard.example");
  marks.changed(form);
  marks.carries(form, between);
  shows("form", "baker.example");
  for (const page of [form, between]) {
    assert.equal(marks.runs(page), true);
    assert.equal(marks.since(page, before), true);
  }
  ends();
  assert.deepEqual([marks.runs(form), marks.since(form, before)], [false, true]);
});

void test("an act in a frame ends the press beside each page that holds one of its domain", () => {
  const { marks, form, agents, shows, holds } = pages();
  shows("agents", "orchard.example");
  shows("form", "baker.example");
  for (const name of ["agents", "form"]) holds(name, "system.example");
  const before = marks.now();
  marks.starts(agents)();
  assert.equal(marks.since(form, before), false, "on the page around it alone");
  const ends = marks.starts(agents);
  marks.inside(agents, ["system.example"]);
  // The frame can be gone from its page before anything reads that again.
  holds("agents");
  assert.equal(marks.runs(form), true);
  ends();
  assert.equal(marks.since(form, before), true);
  assert.equal(marks.since(form, marks.now()), false, "a press after the act");
});

void test("a page whose frame goes while the act runs was reached by it all the same", () => {
  for (const gone of [false, true]) {
    const { marks, form, agents, shows, holds } = pages();
    shows("agents", "orchard.example");
    shows("form", "baker.example");
    for (const name of ["agents", "form"]) holds(name, "system.example");
    const before = marks.now();
    const ends = marks.starts(agents);
    // The agent's own page can take its frame out before the act in it is noted.
    if (gone) holds("agents");
    marks.inside(agents, ["system.example"]);
    holds("form");
    assert.equal(marks.runs(form), true);
    ends();
    assert.deepEqual([marks.runs(form), marks.since(form, before)], [false, true]);
  }
});

void test("so was one that held the domain of the agent's page in a frame as the act began", () => {
  const { marks, form, agents, shows, holds } = pages();
  shows("agents", "system.example");
  shows("form", "baker.example");
  holds("form", "system.example");
  const before = marks.now();
  const ends = marks.starts(agents);
  holds("form");
  assert.equal(marks.runs(form), true);
  ends();
  assert.equal(marks.since(form, before), true);
});

void test("so was one that held the domain the agent's page came to after the act", () => {
  const { marks, form, agents, shows, holds } = pages();
  shows("agents", "orchard.example");
  shows("form", "baker.example");
  holds("form", "harbour.example");
  const before = marks.now();
  marks.starts(agents)();
  shows("agents", "harbour.example");
  marks.changed(agents);
  holds("form");
  assert.equal(marks.since(form, before), true);
});

void test("a page that changes ties nothing to another one while the agent acted on neither", () => {
  const { marks, form, agents, shows, holds } = pages();
  shows("form", "baker.example");
  for (const name of ["agents", "form"]) holds(name, "system.example");
  const before = marks.now();
  marks.changed(form);
  marks.starts(agents)();
  assert.equal(marks.since(form, before), false);
});

void test("an act on a page of a domain ends the press beside a page that holds it in a frame", () => {
  const { marks, form, agents, shows, holds } = pages();
  shows("form", "baker.example");
  holds("form", "system.example");
  shows("agents", "system.example");
  const before = marks.now();
  assert.equal(marks.since(form, before), false, "nothing acted there yet");
  marks.starts(agents)();
  assert.equal(marks.since(form, before), true);
});
