import assert from "node:assert/strict";
import { test } from "node:test";
import { type Steer, steersOf } from "../src/steer.ts";

function turn(send: (id: string, words: string) => Promise<unknown>) {
  const sent: string[] = [];
  let steer: Steer | undefined;
  const steers = steersOf(
    (given) => {
      steer = given;
    },
    (id, words) => {
      sent.push(words);
      return send(id, words);
    },
  );
  const say: Steer = (words) => {
    assert.ok(steer, "The turn takes no words yet");
    return steer(words);
  };
  return { steers, sent, say, takes: () => steer !== undefined };
}

void test("words count as read only once the harness shows that the agent has them", async () => {
  const { steers, say, takes } = turn(() => Promise.resolve());
  assert.ok(!takes());
  steers.open();
  const first = say("Use my second address");
  const second = say("Then stop");
  const [id = "", other = ""] = steers.waiting();
  steers.read(other, 2000);
  assert.equal(await second, 2000);
  assert.deepEqual(steers.waiting(), [id]);
  steers.read(id, 1000);
  steers.dropped(id);
  assert.equal(await first, 1000);
});

void test("words a harness refuses or drops are still to be told", async () => {
  const refused = turn(() => Promise.reject(new Error("No turn to steer")));
  refused.steers.open();
  assert.equal(await refused.say("Wait"), undefined);
  const dropped = turn(() => Promise.resolve());
  dropped.steers.open();
  const words = dropped.say("Wait");
  dropped.steers.dropped(dropped.steers.waiting()[0] ?? "");
  assert.equal(await words, undefined);
});

void test("a turn that ends answers every wait, and is sent nothing after", async () => {
  const { steers, say, sent } = turn(() => Promise.resolve());
  steers.open();
  const words = [say("One"), say("Two")];
  steers.end();
  assert.deepEqual(await Promise.all(words), [undefined, undefined]);
  assert.equal(await say("Three"), undefined);
  assert.deepEqual(sent, ["One", "Two"]);
});
