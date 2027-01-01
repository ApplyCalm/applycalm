// The order of a quit, and what a further press of Quit does (quit.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { quitSteps } from "../../src/main/quit-steps.ts";
import { pageWork, untilOver } from "../../src/main/under-way.ts";

const LIMIT = { timeout: 20_000 };
const turnsOfLoop = () => new Promise(setImmediate);

/** A quit whose stops and saves end when the test says, with what it did in order. */
function quit(stallMs = 0) {
  const did: string[] = [];
  const stops = Promise.withResolvers<void>();
  const saves = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let begun = 0;
  const steps = quitSteps({
    finish: () => stops.promise,
    save: async () => {
      did.push("save");
      const save = saves[begun];
      begun += 1;
      await save?.promise;
    },
    leave: () => void did.push("leave"),
    exit: () => void did.push("exit"),
    stallMs,
  });
  return { did, stops, saves, steps };
}

void test(
  "the sites are saved once the stops have ended, and then the app leaves",
  LIMIT,
  async () => {
    const { did, stops, saves, steps } = quit();
    const over = steps.run();
    await turnsOfLoop();
    assert.deepEqual(did, []);
    stops.resolve();
    await turnsOfLoop();
    assert.deepEqual(did, ["save"]);
    assert.equal(steps.isGone(), false);
    saves[0]?.resolve();
    await over;
    assert.deepEqual(did, ["save", "leave"]);
    assert.equal(steps.isGone(), true);
  },
);

void test(
  "what the page asks to keep during the save is kept before the app leaves",
  LIMIT,
  async () => {
    const { did, stops, saves, steps } = quit();
    const over = steps.run();
    stops.resolve();
    await turnsOfLoop();
    const setting = Promise.withResolvers<void>();
    void untilOver(pageWork, setting.promise);
    saves[0]?.resolve();
    await turnsOfLoop();
    assert.deepEqual(did, ["save"]);
    setting.resolve();
    await over;
    assert.deepEqual(did, ["save", "leave"]);
  },
);

void test(
  "a failed save hides no failed stop, and the app leaves all the same",
  LIMIT,
  async () => {
    const { did, stops, saves, steps } = quit();
    const over = steps.run();
    stops.reject(new Error("Made-up stop"));
    saves[0]?.reject(new Error("Made-up save"));
    await assert.rejects(over, (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.deepEqual(error.errors.map(String), ["Error: Made-up stop", "Error: Made-up save"]);
      return true;
    });
    assert.deepEqual(did, ["save", "leave"]);
  },
);

void test("a further Quit waits for the time the stops and the save have", LIMIT, async () => {
  const { did, steps } = quit(60_000);
  void steps.run();
  steps.again();
  await turnsOfLoop();
  assert.deepEqual(did, []);
});

void test("a further Quit saves once more and ends the app", LIMIT, async () => {
  const { did, saves, steps } = quit();
  void steps.run();
  steps.again();
  await turnsOfLoop();
  assert.deepEqual(did, ["save"]);
  saves[0]?.resolve();
  await turnsOfLoop();
  assert.deepEqual(did, ["save", "exit"]);
});

void test(
  "one more press during that last save ends the app at once, and only once",
  LIMIT,
  async () => {
    const { did, stops, saves, steps } = quit();
    const over = steps.run();
    steps.again();
    steps.again();
    steps.again();
    assert.deepEqual(did, ["save", "exit"]);
    for (const save of saves) save.resolve();
    stops.resolve();
    await over;
    await turnsOfLoop();
    assert.equal(did.filter((what) => what === "exit").length, 1);
    assert.equal(did.includes("leave"), false);
  },
);

void test(
  "an app that was let go, as into an update, is ended by no press before or after",
  LIMIT,
  async () => {
    const { did, stops, saves, steps } = quit();
    const over = steps.run();
    steps.again();
    stops.resolve();
    await turnsOfLoop();
    // The quit's own save is over first, and the one of the press still runs.
    saves[1]?.resolve();
    await over;
    steps.again();
    saves[0]?.resolve();
    await turnsOfLoop();
    assert.deepEqual(did, ["save", "save", "leave"]);
  },
);
