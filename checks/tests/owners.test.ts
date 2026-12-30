import assert from "node:assert/strict";
import { test } from "node:test";
import { findOwnerFaults } from "../owners.ts";

void test("a judge path with no owner is a fault, and a folder's line covers what is in it", () => {
  const owners = ["# /checks/none.ts @owner", "/checks/ @owner", "/tsconfig.json @owner"].join(
    "\n",
  );
  const paths = [
    "checks/",
    "checks/lib.ts",
    "tsconfig.json",
    "packages/ui/tsconfig.json",
    "apps/a.ts",
  ];
  assert.deepEqual(
    findOwnerFaults(owners, paths).map(({ message }) => message),
    [
      'It names no owner for "packages/ui/tsconfig.json", a judge path.',
      'It names no owner for "apps/a.ts", a judge path.',
    ],
  );
});

void test("a line without an owner takes the owner from what it names, so it is a fault", () => {
  for (const line of ["/checks/pins.ts", "/checks/pins.ts # the owner", "/checks/*.ts"])
    assert.deepEqual(
      findOwnerFaults(`/checks/ @owner\n${line}`, ["checks/"]).map(({ message }) => message),
      [`Its line "${line}" names no owner.`],
    );
  assert.deepEqual(findOwnerFaults("/checks/ @owner # Why.", ["checks/"]), []);
});

void test("a line GitHub cannot read, or one that names someone else, is a fault", () => {
  assert.deepEqual(
    findOwnerFaults("/checks/ @owner bogus", ["checks/"]).map(({ message }) => message),
    [
      'Its line "/checks/ @owner bogus" names no owner.',
      'It names no owner for "checks/", a judge path.',
    ],
  );
  assert.deepEqual(
    findOwnerFaults("/checks/ @owner\n/checks/pins.ts @other", ["checks/"]).map(
      ({ message }) => message,
    ),
    ['Its line "/checks/pins.ts @other" names another owner than the first line.'],
  );
});
