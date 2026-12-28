// Whether the agent has something to go on with beside what waits for the person.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesOn, noRoomIn } from "../../../src/renderer/turn/goes-on.ts";

const entry = (why: "turn" | "forms" | "restart") => ({ application: "7", why, room: true });
const line = (...entries: ReturnType<typeof entry>[]) => ({ running: null, entries });

void test("only one that waits for its turn goes on by itself", () => {
  assert.equal(goesOn(line(entry("turn")), []), true);
  assert.equal(goesOn(line(entry("forms"), entry("restart")), []), false);
  assert.equal(goesOn(undefined, []), false);
  assert.equal(goesOn({ running: "3", entries: [] }, [{ id: "3" }]), true);
});

void test("the line stands still where no page has room", () => {
  assert.equal(noRoomIn(line(entry("forms"))), true);
  assert.equal(noRoomIn(line(entry("turn"))), false);
  assert.equal(noRoomIn(undefined), false);
});
