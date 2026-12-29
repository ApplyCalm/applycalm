// One pointing at the page's fields: what the main process tells of it reaches the message it is
// for and no other, and whatever way it ends here, the main process is told to end it too, as it
// keeps the person's mouse and keys from the page meanwhile.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PointedField } from "@applycalm/core/message-fields";
import {
  newAsk,
  type PointingHears,
  startsPointing,
} from "../../../src/renderer/workspace/pointing-session.ts";
import type { PageAskToPoint, PagePointEvent } from "../../../src/shared/page-point.ts";

const CITY: PointedField = {
  question: "City",
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
};

/** The main process's side as the page sees it, which answers when the test says so. */
function mainSide() {
  const listeners = new Set<(event: PagePointEvent) => void>();
  const stopped: number[] = [];
  const answer = Promise.withResolvers<boolean>();
  return {
    stopped,
    answer,
    tell: (event: PagePointEvent) => listeners.forEach((listener) => listener(event)),
    calls: {
      pointAtPage: () => answer.promise,
      stopPointing: ({ session }: { readonly session: number }) => {
        stopped.push(session);
        return Promise.resolve();
      },
      onPagePoint: (listener: (event: PagePointEvent) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
}

function hearing() {
  const heard: unknown[] = [];
  const hears: PointingHears = {
    answered: (began) => heard.push(began),
    over: (field) => heard.push(["over", field?.question]),
    picked: (field) => heard.push(["picked", field.question]),
    ended: (why) => heard.push(["ended", why]),
    trouble: () => heard.push("trouble"),
  };
  return { heard, hears };
}

const pickedIn = ({ application, session }: PageAskToPoint): PagePointEvent => ({
  kind: "picked",
  field: CITY,
  application,
  session,
});

void test("a pick of another application, or of a pointing before, is dropped", () => {
  const main = mainSide();
  const { heard, hears } = hearing();
  const before = newAsk("7", "#c84200");
  const now = newAsk("7", "#c84200");
  assert.notEqual(before.session, now.session);
  startsPointing(main.calls, now, hears);
  main.tell(pickedIn(before));
  main.tell(pickedIn({ ...now, application: "8" }));
  assert.deepEqual(heard, []);
  main.tell(pickedIn(now));
  assert.deepEqual(heard, [["picked", "City"]]);
});

void test("a pick that comes once the pointing ended here is dropped", () => {
  const main = mainSide();
  const { heard, hears } = hearing();
  const ask = newAsk("7", "#c84200");
  // The bridge can hand over an event it took before the page stopped listening.
  const calls = {
    ...main.calls,
    onPagePoint: (listener: (event: PagePointEvent) => void) => {
      main.calls.onPagePoint(listener);
      return () => undefined;
    },
  };
  startsPointing(calls, ask, hears)();
  main.tell(pickedIn(ask));
  assert.deepEqual(heard, []);
});

void test("a pointing that ends here before the main process answered is ended there too", async () => {
  const main = mainSide();
  const { heard, hears } = hearing();
  const ask = newAsk("7", "#c84200");
  const end = startsPointing(main.calls, ask, hears);
  end();
  assert.deepEqual(main.stopped, [ask.session]);
  main.answer.resolve(true);
  await main.answer.promise;
  assert.deepEqual(heard, [], "nothing shows as begun");
});

void test("a start that fails once the pointing ended here is no trouble", async () => {
  const main = mainSide();
  const { heard, hears } = hearing();
  startsPointing(main.calls, newAsk("7", "#c84200"), hears)();
  main.answer.reject(new Error("the tab closed"));
  await main.answer.promise.catch(() => undefined);
  await Promise.resolve();
  assert.deepEqual(heard, []);
});

void test("the page hears that it began, that it did not, or that it failed", async () => {
  for (const [began, told] of [
    [true, true],
    [false, false],
    [undefined, "trouble"],
  ] as const) {
    const main = mainSide();
    const { heard, hears } = hearing();
    startsPointing(main.calls, newAsk("7", "#c84200"), hears);
    if (began === undefined) main.answer.reject(new Error("the tab closed"));
    else main.answer.resolve(began);
    await main.answer.promise.catch(() => undefined);
    await Promise.resolve();
    assert.deepEqual(heard, [told]);
  }
});
