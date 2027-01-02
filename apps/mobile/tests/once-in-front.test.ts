import assert from "node:assert/strict";
import { test } from "node:test";
import { onceInFront } from "../src/once-in-front.ts";

type State = string | null | undefined;

/** The phone's system as it tells the app where it is. */
function system(currentState: State) {
  const heard = new Set<(state: State) => void>();
  return {
    currentState,
    addEventListener: (_: "change", hears: (state: State) => void) => {
      heard.add(hears);
      return { remove: () => void heard.delete(hears) };
    },
    tells: (state: State) => {
      for (const hears of heard) hears(state);
    },
    listeners: () => heard.size,
  };
}

void test("an app that starts in front begins at once", () => {
  let begun = 0;
  const phone = system("active");
  onceInFront(phone, () => (begun += 1));
  assert.deepEqual([begun, phone.listeners()], [1, 0]);
});

void test("an app that iOS starts behind the lock screen begins once it comes to the front", () => {
  for (const state of ["background", "inactive", "unknown"] as const) {
    let begun = 0;
    const phone = system(state);
    onceInFront(phone, () => (begun += 1));
    phone.tells("background");
    phone.tells("inactive");
    assert.equal(begun, 0, state);
    phone.tells("active");
    phone.tells("background");
    phone.tells("active");
    assert.deepEqual([begun, phone.listeners()], [1, 0], state);
  }
});

void test("an app that closes before it was in front begins nothing", () => {
  let begun = 0;
  const phone = system("background");
  onceInFront(phone, () => (begun += 1))();
  phone.tells("active");
  assert.deepEqual([begun, phone.listeners()], [0, 0]);
});
