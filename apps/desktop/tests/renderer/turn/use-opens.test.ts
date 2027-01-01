// What a press on Open page says once the person went on to something else. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openedAt } from "../../../src/renderer/turn/use-opens.ts";

const HERE = "#applications/turn/addresses/7";
const THERE = "#applications/turn/addresses/8";
/** The page at `HERE`, which the person leaves for `THERE` while the page of the site opens. */
function leaving() {
  let at = HERE;
  const go = (to: string) => {
    at = to;
  };
  return { address: { current: () => at, go }, leave: () => go(THERE) };
}

void test("a page that did not open says so while the person is still there", async () => {
  const { address } = leaving();
  assert.equal(await openedAt(address, HERE, () => Promise.resolve(false)), false);
  assert.equal(await openedAt(address, HERE, () => Promise.resolve(true)), true);
  const none = new Error("no answer");
  await assert.rejects(
    openedAt(address, HERE, () => Promise.reject(none)),
    (thrown) => thrown === none,
  );
});

void test("an answer that comes after the person left the row says nothing there", async () => {
  const late = leaving();
  const said = openedAt(late.address, HERE, () => {
    late.leave();
    return Promise.resolve(false);
  });
  assert.equal(await said, true);
  const failed = leaving();
  const threw = openedAt(failed.address, HERE, () => {
    failed.leave();
    return Promise.reject(new Error("no answer"));
  });
  assert.equal(await threw, true);
});
