// The addresses of a job search (DESIGN.md, The frame).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applicationsAt,
  newInSearch,
  searchHref,
  searchOfNew,
} from "../../../src/renderer/applications/search-route.ts";

void test("an Applications address names an application, a job search or neither", () => {
  assert.deepEqual(applicationsAt("applications/12"), { application: "12", search: undefined });
  assert.deepEqual(applicationsAt(searchHref("3").slice(1)), {
    application: undefined,
    search: "3",
  });
  for (const route of ["applications", "applications/", "applications/search", "applications/3/4"])
    assert.deepEqual(applicationsAt(route), { application: undefined, search: undefined });
});

void test("a new application's address names the job search it starts in", () => {
  assert.equal(searchOfNew(newInSearch("3")), "3");
  assert.equal(searchOfNew("workspace/new/3"), "3");
  for (const address of ["", "#workspace/new", "#workspace/3", "#workspace/new/x"])
    assert.equal(searchOfNew(address), null);
});
