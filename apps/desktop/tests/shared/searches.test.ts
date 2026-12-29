// What the page may send about job searches (rule 26). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  MoveSearchSchema,
  PutInSearchSchema,
  RenameSearchSchema,
  SEARCH_NAME_MAX,
  nameWithSite,
  searchNameOf,
  searchNumber,
} from "../../src/shared/searches.ts";

const rename = Schema.decodeUnknownSync(RenameSearchSchema);

void test("a search's name loses the spaces around it, and an empty or endless one is refused", () => {
  assert.equal(rename({ search: "3", name: "  Backend, remote " }).name, "Backend, remote");
  const longest = "a".repeat(SEARCH_NAME_MAX);
  assert.equal(rename({ search: "3", name: longest }).name, longest);
  for (const name of ["", "   ", `${longest}a`, 7])
    assert.throws(() => rename({ search: "3", name }));
});

void test("a search and an application are named by their numbers, and none by null", () => {
  assert.throws(() => rename({ search: "3 OR 1", name: "Remote" }));
  const move = Schema.decodeUnknownSync(MoveSearchSchema);
  assert.deepEqual(move({ search: "3", before: null }), { search: "3", before: null });
  assert.throws(() => move({ search: "3", before: "last" }));
  const put = Schema.decodeUnknownSync(PutInSearchSchema);
  assert.deepEqual(put({ application: "12", search: null }), { application: "12", search: null });
  assert.throws(() => put({ application: "", search: "3" }));
  assert.equal(searchNumber("12"), 12);
  assert.equal(searchNumber(null), null);
});

void test("a search takes its name from the wishes, with the comma of their own script", () => {
  assert.equal(searchNameOf(["Frontend engineer", "Berlin"]), "Frontend engineer, Berlin");
  assert.equal(searchNameOf(["مهندسة واجهات", "القاهرة"]), "مهندسة واجهات، القاهرة");
  assert.equal(searchNameOf([], " Openings ", "jobs.example.com"), "Openings");
  assert.equal(searchNameOf([], "", "jobs.example.com"), "jobs.example.com");
});

void test("a long name ends in no half of a character, with a site after it or without", () => {
  const long = `${"a".repeat(SEARCH_NAME_MAX - 1)}🗺️`;
  assert.equal(searchNameOf([long]), "a".repeat(SEARCH_NAME_MAX - 1));
  const beside = nameWithSite(`${"a".repeat(72)}🗺️ maps`, "a.io");
  assert.equal(beside, `${"a".repeat(72)} · a.io`);
  assert.equal(beside.isWellFormed(), true);
});

const site = (length: number) => `${"s".repeat(length - 3)}.io`;

void test("a site too long to stand beside a name is the whole name", () => {
  assert.equal(nameWithSite("Maps", site(76)), `M · ${site(76)}`);
  for (const length of [77, 78, SEARCH_NAME_MAX])
    assert.equal(nameWithSite("Maps", site(length)), site(length));
  assert.equal(nameWithSite("Maps", site(200)), "s".repeat(SEARCH_NAME_MAX));
});
