// Which pages an act of the agent's may reach (ARCHITECTURE §4.4): only there does it end the
// person's press. Real tabs, their openers and their sites are tested in apps/desktop/tests/e2e.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actMarks } from "../src/act-marks.ts";

const pair = (...names: readonly string[]) => names.toSorted().join("-");

/** Pages by name, with the pairs whose scripts reach each other, and those that cannot be read. */
function pages() {
  const all = ["form", "between", "agents", "other"].map((name) => ({ name }));
  const pairs = new Set<string>();
  const unread = new Set<string>();
  const named = (name: string) => {
    const page = all.find((one) => one.name === name);
    assert.ok(page);
    return page;
  };
  const groupOf = (page: { readonly name: string }) => {
    if (unread.has(page.name)) return undefined;
    const group = new Set([page]);
    for (const from of group)
      for (const each of all) if (pairs.has(pair(from.name, each.name))) group.add(each);
    return [...group];
  };
  const marks = actMarks(groupOf);
  return {
    marks,
    form: named("form"),
    between: named("between"),
    agents: named("agents"),
    links: (one: string, other: string) => void pairs.add(pair(one, other)),
    cuts: (one: string, other: string) => void pairs.delete(pair(one, other)),
    goes: (name: string) => void unread.add(name),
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
