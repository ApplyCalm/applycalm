import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { onceInFront, readInFront } from "../src/once-in-front.ts";

type State = string | null | undefined;

/** The phone's system as it tells the app where it is. */
function system(first: State) {
  const heard = new Set<(state: State) => void>();
  const phone = {
    currentState: first,
    addEventListener: (_: "change", hears: (state: State) => void) => {
      heard.add(hears);
      return { remove: () => void heard.delete(hears) };
    },
    tells: (state: State) => {
      phone.currentState = state;
      for (const hears of heard) hears(state);
    },
    listeners: () => heard.size,
  };
  return phone;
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

void test("what a phone locked again could not give is read once more when the app is back in front", async () => {
  const phone = system("active");
  const answers = [false, true];
  const asked: boolean[] = [];
  const stop = readInFront(phone, async (isInFront) => {
    if (asked.length === 0) phone.tells("background");
    asked.push(isInFront());
    return answers.shift() ?? false;
  });
  await nextTurn();
  assert.deepEqual([asked, phone.listeners()], [[false], 1]);
  phone.tells("active");
  await nextTurn();
  assert.deepEqual([asked.length, phone.listeners()], [2, 0]);
  stop();
});

void test("an app that left the front during the read was not in front, also once it is back", async () => {
  const phone = system("active");
  const asked: boolean[] = [];
  const stop = readInFront(phone, async (isInFront) => {
    if (asked.length === 0) {
      phone.tells("background");
      phone.tells("active");
    }
    asked.push(isInFront());
    return isInFront();
  });
  await nextTurn();
  assert.deepEqual([asked, phone.listeners()], [[false, true], 0]);
  stop();
});

void test("an app that closes during the read does not read again", async () => {
  const phone = system("active");
  let reads = 0;
  const stop = readInFront(phone, async () => {
    reads += 1;
    return false;
  });
  stop();
  await nextTurn();
  phone.tells("active");
  assert.deepEqual([reads, phone.listeners()], [1, 0]);
});
