// What the page may send about job searches (rule 26). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  MoveSearchSchema,
  PutInSearchSchema,
  RenameSearchSchema,
  SEARCH_NAME_MAX,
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
