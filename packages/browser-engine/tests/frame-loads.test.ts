// Who began the load of each frame of a page, which tells whose press sent a form that loads another
// frame or the whole tab.
import assert from "node:assert/strict";
import { test } from "node:test";
import { frameLoads } from "../src/frame-loads.ts";

const MAIN = 1;
const FORM = 7;

void test("a load is by the frame that began it last, until the page leaves", () => {
  const loads = frameLoads();
  loads.starts(FORM, MAIN);
  loads.starts(FORM, FORM);
  // The form in the frame loads the whole tab, and its request leaves before the new page comes.
  loads.starts(MAIN, FORM);
  assert.deepEqual([loads.begunBy(FORM), loads.begunBy(MAIN)], [FORM, FORM]);
  loads.left();
  assert.deepEqual([loads.begunBy(FORM), loads.begunBy(MAIN)], [undefined, undefined]);
  loads.starts(MAIN, MAIN);
  assert.equal(loads.begunBy(MAIN), MAIN);
});
