import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isOther,
  isOtherPage,
  OTHER_ROUTE,
  otherJobIn,
  otherJobRoute,
  otherPageRoute,
} from "../../../src/renderer/other/other-route.ts";

void test("the list, an application and its page each have an address of their own", () => {
  const [job, page] = [otherJobRoute("7"), otherPageRoute("7")];
  assert.deepEqual([OTHER_ROUTE, job, page].map(isOther), [true, true, true]);
  assert.deepEqual([OTHER_ROUTE, job, page].map(otherJobIn), [undefined, "7", "7"]);
  assert.deepEqual([OTHER_ROUTE, job, page].map(isOtherPage), [false, false, true]);
});

void test("an address that is not one of these opens no application and no page", () => {
  for (const route of ["others/7", "other/x/page", "other/7/pages", "other/7/page/2"]) {
    assert.equal(otherJobIn(route), undefined, route);
    assert.equal(isOtherPage(route), false, route);
  }
});
