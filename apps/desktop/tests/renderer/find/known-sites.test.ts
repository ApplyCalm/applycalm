// The sites the first step of a new search offers. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { knownSites } from "../../../src/renderer/find/known-sites.ts";

const look = (id: string, site: string | null) => ({
  id,
  name: `Search ${id}`,
  now: "found" as const,
  site,
  lookedAt: null,
  jobs: 1,
  fresh: 0,
  early: false,
  read: 1,
  missed: 0,
  pages: 0,
  follows: false,
});

void test("each site stands once, by the page read last, and one only agreed to comes after", () => {
  const looks = [
    look("4", null),
    look("3", "jobs.example.com"),
    look("2", "board.example.org"),
    look("1", "jobs.example.com"),
  ];
  assert.deepEqual(knownSites(looks, ["board.example.org", "careers.example.net"]), [
    { host: "jobs.example.com", search: "3" },
    { host: "board.example.org", search: "2" },
    { host: "careers.example.net", search: null },
  ]);
});

void test("no more than six are offered", () => {
  const hosts = Array.from({ length: 9 }, (_none, at) => `site${String(at)}.example.com`);
  assert.equal(knownSites([], hosts).length, 6);
});
