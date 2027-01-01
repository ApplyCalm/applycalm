// What becomes of a request whose weighing fails (ARCHITECTURE §4.4, layer 3). The requests of a real
// tab are tested in apps/desktop/tests/e2e/file-sends.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer } from "../src/held.ts";
import { holdsOnFailure } from "../src/sent.ts";

const PAGE = "a page";
const unread = new Error("It could not be read");
const fails = (): never => {
  throw unread;
};

const passes = (_details: unknown, answer: Answer): void => answer({ cancel: false });
const passesAndFails = (details: unknown, answer: Answer): never => {
  passes(details, answer);
  return fails();
};

/** What is held and answered for a request of `page` when `weigh` weighs it and `hold` holds it. */
function weighed(
  weigh: (details: unknown, answer: Answer) => void,
  page?: string,
  hold: () => void = () => undefined,
) {
  const [held, answers]: [string[], unknown[]] = [[], []];
  const on = holdsOnFailure<string, { readonly webContents?: string }>(weigh, (each) => {
    held.push(each);
    hold();
  });
  let failed = false;
  try {
    on(page === undefined ? {} : { webContents: page }, (response) => answers.push(response));
  } catch (error) {
    assert.equal(error, unread);
    failed = true;
  }
  return { held, answers, failed };
}

void test("a request that cannot be weighed waits for the person, and the failure is told", () => {
  assert.deepEqual(weighed(fails, PAGE), { held: [PAGE], answers: [], failed: true });
});

void test("one that cannot be held either goes nowhere, and neither does one of no page", () => {
  const stopped = [{ cancel: true }];
  assert.deepEqual(
    weighed(fails, PAGE, () => {
      throw new Error("Cannot hold");
    }),
    { held: [PAGE], answers: stopped, failed: true },
  );
  assert.deepEqual(weighed(fails), { held: [], answers: stopped, failed: true });
});

void test("a request is answered once, whatever fails after its answer", () => {
  const went = [{ cancel: false }];
  assert.deepEqual(weighed(passesAndFails, PAGE), { held: [], answers: went, failed: true });
  assert.deepEqual(weighed(passes, PAGE), { held: [], answers: went, failed: false });
});
