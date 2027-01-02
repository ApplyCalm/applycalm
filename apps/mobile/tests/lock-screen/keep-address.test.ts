import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { keepAddress } from "../../src/lock-screen/keep-address.ts";

/** The phone's system, which started the app with `first` and can open it with more addresses. */
function system(first: Promise<string | null>) {
  const heard = new Set<(event: { readonly url: string }) => void>();
  return {
    getInitialURL: () => first,
    addEventListener: (_: "url", hears: (event: { readonly url: string }) => void) => {
      heard.add(hears);
      return { remove: () => void heard.delete(hears) };
    },
    opens: (url: string) => {
      for (const hears of heard) hears({ url });
    },
  };
}

void test("a tap before the screens stand opens what it shows once they do, and only once", async () => {
  const phone = system(Promise.resolve(null));
  const follows = keepAddress(phone);
  await nextTurn();
  // The app runs behind the lock, and draws its screens once the phone is unlocked.
  phone.opens("applycalm-test://7");
  const got: string[] = [];
  const stop = follows((address) => got.push(address));
  assert.deepEqual(got, ["applycalm-test://7"]);
  phone.opens("applycalm-test://8");
  stop();
  follows((address) => got.push(address));
  assert.deepEqual(got, ["applycalm-test://7", "applycalm-test://8"]);
});

void test("the address the app started with is heard, also by screens that came first", async () => {
  const late = keepAddress(system(Promise.resolve("applycalm-test://3")));
  const early = keepAddress(system(Promise.resolve("applycalm-test://4")));
  const got: string[] = [];
  early((address) => got.push(address));
  await nextTurn();
  late((address) => got.push(address));
  assert.deepEqual(got, ["applycalm-test://4", "applycalm-test://3"]);
});

void test("a tap after the start counts, though the phone tells of the start later", async () => {
  const start = Promise.withResolvers<string | null>();
  const phone = system(start.promise);
  const follows = keepAddress(phone);
  phone.opens("applycalm-test://9");
  start.resolve("applycalm-test://3");
  await nextTurn();
  const got: string[] = [];
  follows((address) => got.push(address));
  assert.deepEqual(got, ["applycalm-test://9"]);
});
