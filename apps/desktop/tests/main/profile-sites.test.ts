// The sites a browser profile holds sign-ins of, as Remove names them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { sitesOf } from "../../src/main/profile-sites.ts";

void test("each site is named once, with its own subdomains under it", () => {
  assert.deepEqual(
    sitesOf([
      ".orchard-lane.example",
      "www.orchard-lane.example",
      "login.orchard-lane.example",
      "mill-road.example",
      "not-mill-road.example",
      ".mill-road.example",
    ]),
    ["mill-road.example", "not-mill-road.example", "orchard-lane.example"],
  );
  assert.deepEqual(sitesOf([]), []);
});
