// What the phone tells the person of on another screen: only what began to wait since they knew.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { NewNeeds, SHOWN_MS } from "../../src/jobs/new-needs.ts";
import type { LinkView } from "@applycalm/core/phone-side/phone-link";
import { LANDED_MS } from "../../src/parts/landing.ts";
import { ROW } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { TestClock } from "../../../../packages/core/tests/phone-side/test-clock.ts";

type Waiting = NeedsYou["waiting"];

const need = (application: string, key = "question 1") => ({ ...ROW, application, key });
const paired = (waiting: Waiting | undefined, old = false): LinkView => ({
  state: "paired",
  connection: "open",
  host: "192.168.1.20",
  waiting,
  old,
});

/** The person at the live page of application 7, which waits for them, as the phone knows. */
function atLive() {
  const clock = new TestClock();
  let view: LinkView = { state: "starting" };
  const hears = new Set<() => void>();
  const news = new NewNeeds(
    {
      view: () => view,
      listen: (changed) => {
        hears.add(changed);
        return () => hears.delete(changed);
      },
    },
    clock,
  );
  const says = (next: LinkView) => {
    view = next;
    for (const changed of hears) changed();
  };
  says(paired([need("7")]));
  news.at({ name: "live", params: { application: "7" } });
  return { clock, news, says, named: () => news.shown().map(({ application }) => application) };
}

void test("another application that starts to wait is told once, and goes by itself", () => {
  const { clock, says, named } = atLive();
  assert.deepEqual(named(), []);
  says(paired([need("7"), need("8")]));
  assert.deepEqual(named(), ["8"]);
  // The computer sends the list again after each change of anything in it.
  says(paired([need("7"), need("8")]));
  assert.equal(clock.asked, 1);
  clock.pass(SHOWN_MS);
  assert.deepEqual(named(), []);
  says(paired([need("7"), need("8")]));
  assert.deepEqual(named(), []);
});

void test("what waited as the app started is on the first screen and no news", () => {
  const { news, says, named } = atLive();
  says({ state: "alone", removed: false });
  news.at({ name: "cv", params: { id: "1" } });
  says(paired(undefined));
  says(paired([need("7"), need("8")]));
  assert.deepEqual(named(), []);
});

void test("what began while the connection was lost is told once the list is new again", () => {
  const { says, named } = atLive();
  says(paired([need("7")], true));
  says(paired([need("7"), need("8")]));
  assert.deepEqual(named(), ["8"]);
});

void test("the next thing of the same application is told, and the same one is not", () => {
  const { news, says, named } = atLive();
  news.at({ name: "cvs" });
  says(paired([need("7", "ready 2")]));
  assert.deepEqual(named(), ["7"]);
});

void test("the application on the screen and the list of what waits say it themselves", () => {
  const { news, says, named } = atLive();
  says(paired([need("7", "ready 2")]));
  assert.deepEqual(named(), []);
  for (const name of ["tabs", "needsYouTab", "needsYou"]) {
    news.at({ name });
    says(paired([need("8", name)]));
    assert.deepEqual(named(), []);
  }
});

void test("it goes once the person comes to it, closes it or it waits no more", () => {
  const { news, says, named } = atLive();
  const comes = (key: string) => {
    news.at({ name: "live", params: { application: "7" } });
    says(paired([need("8", key)]));
    assert.deepEqual(named(), ["8"]);
  };
  comes("a");
  news.at({ name: "application", params: { application: "8" } });
  assert.deepEqual(named(), []);
  comes("b");
  news.close();
  assert.deepEqual(named(), []);
  comes("c");
  says(paired([need("7")]));
  assert.deepEqual(named(), []);
  comes("d");
  says({ state: "alone", removed: true });
  assert.deepEqual(named(), []);
});

void test("a second one joins the first, which stays where the person may be pressing", () => {
  const { clock, says, named } = atLive();
  says(paired([need("8")]));
  says(paired([need("9"), need("8")]));
  assert.deepEqual(named(), ["8", "9"]);
  // Both have the whole time.
  assert.equal(clock.waiting.length, 1);
  assert.equal(clock.asked, 2);
});

void test("the one that was behind the first has the whole time once it is the first", () => {
  const { clock, news, says, named } = atLive();
  says(paired([need("7"), need("8"), need("9")]));
  news.at({ name: "application", params: { application: "8" } });
  assert.deepEqual(named(), ["9"]);
  assert.equal(clock.asked, 2);
  assert.equal(clock.waiting.length, 1);
});

void test("its time stands still behind a sheet, while the app is away and with a screen reader", () => {
  const { clock, news, says, named } = atLive();
  const reads = news.hold();
  says(paired([need("8")]));
  const sheetGoes = news.hold();
  clock.pass();
  assert.deepEqual(named(), ["8"]);
  reads();
  clock.pass();
  assert.deepEqual(named(), ["8"]);
  sheetGoes();
  clock.pass(SHOWN_MS);
  assert.deepEqual(named(), []);
});

void test("its place takes the press that was meant for it for a moment", () => {
  const { clock, news, says } = atLive();
  says(paired([need("8")]));
  assert.equal(news.left(), false);
  news.close();
  assert.equal(news.left(), true);
  clock.pass(LANDED_MS);
  assert.equal(news.left(), false);
  says(paired([need("8"), need("9")]));
  news.close();
  says(paired([need("8"), need("9"), need("10")]));
  assert.equal(news.left(), false);
});

void test("one that was behind another of its application is no news when it is back", () => {
  const { says, news, named } = atLive();
  says(paired([need("8", "helper 1")]));
  news.close();
  says(paired([need("8", "question 2")]));
  news.close();
  says(paired([need("8", "helper 1")]));
  assert.deepEqual(named(), []);
});

void test("one that waits again once its application waited for nothing is told again", () => {
  const { says, news, named } = atLive();
  says(paired([need("8")]));
  news.close();
  says(paired([]));
  says(paired([need("8")]));
  assert.deepEqual(named(), ["8"]);
});

void test("what a card on the screen offers already is not told as well, not for a moment", () => {
  const { says, news, named } = atLive();
  let told = 0;
  news.listen(() => {
    told += 1;
  });
  const goes = news.offers((waiting) => waiting[0]?.application);
  says(paired([need("8")]));
  assert.deepEqual(named(), []);
  assert.equal(told, 0);
  says(paired([need("8", "ready 2"), need("9")]));
  assert.deepEqual(named(), ["9"]);
  goes();
  says(paired([need("8", "question 3"), need("9")]));
  assert.deepEqual(named(), ["9", "8"]);
});
