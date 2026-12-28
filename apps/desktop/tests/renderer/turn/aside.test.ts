// Whether an application that left the page still waits with a question. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isAside } from "../../../src/renderer/turn/aside.ts";

void test("one the person put aside waits still, and one that is answered does not", () => {
  const all = [
    { id: "1", waiting: "question" },
    { id: "2", waiting: "question" },
    { id: "3" },
    { id: "4", waiting: "ready" },
  ] as const;
  const aside = ["1", "2", "3", "4", "5"].filter((id) => isAside(id, [{ id: "1" }], all));
  assert.deepEqual(aside, ["2"]);
});
