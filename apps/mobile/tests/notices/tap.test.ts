import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { tapOn } from "../../src/notices/tap.ts";

void test("a tap on a notification opens its application, and the list where it names none", () => {
  deepEqual(tapOn({ application: "7" }), { application: "7" });
  for (const none of [undefined, null, {}, { application: 7 }, { application: "../7" }, "7"])
    deepEqual(tapOn(none), { application: undefined });
});
