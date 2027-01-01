// The application the window has open, which a call about it can come before (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openNow } from "../../src/main/open-now.ts";
import { openedAt } from "../../src/shared/open-application.ts";

void test("a call about the open application goes on at once", async () => {
  const open = openNow();
  open.set(4);
  assert.equal(open.now(), 4);
  assert.equal(await open.comes(4), true);
});

void test("a call made as the page goes to an application waits until the window has it open", async () => {
  const open = openNow();
  open.set(4);
  const told: string[] = [];
  const comes = open.comes(7).then((came) => told.push(`came ${String(came)}`));
  // The page went by another address first, whose news comes first too.
  open.set(undefined);
  await Promise.resolve();
  told.push("open");
  open.set(7);
  await comes;
  assert.deepEqual(told, ["open", "came true"]);
});

void test("two calls wait each for their own application", async () => {
  const open = openNow();
  const told: string[] = [];
  const tells = (id: number) =>
    open.comes(id).then((came) => told.push(`${id} came ${String(came)}`));
  const [seven, eight] = [tells(7), tells(8)];
  open.set(8);
  await eight;
  assert.deepEqual(told, ["8 came true"], "the other one still waits");
  open.set(7);
  await seven;
  assert.deepEqual(told, ["8 came true", "7 came true"]);
});

void test("an application the person left meanwhile never comes, and the call ends", async () => {
  const open = openNow(1);
  open.set(4);
  assert.equal(await open.comes(7), false);
});

void test("the person is at the last application while another page of the app is open, and at none in a new one", () => {
  const open = openNow();
  const goes = (hash: string, inPage = true) => {
    const opened = openedAt(hash, inPage);
    if (opened !== undefined) open.set(opened.application, opened.beside);
    return [open.now(), open.at()];
  };
  assert.deepEqual(goes("#profile"), [undefined, undefined]);
  assert.deepEqual(goes("#workspace/4"), [4, 4]);
  // Settings lies over the application, which stays open behind it.
  assert.deepEqual(goes("#settings"), [4, 4]);
  for (const hash of ["#profile", "#applications/7"])
    assert.deepEqual(goes(hash), [undefined, 4], hash);
  assert.deepEqual(goes("#workspace/7"), [7, 7]);
  for (const hash of ["#workspace", "#workspace/new", ""]) {
    goes("#workspace/7");
    assert.deepEqual(goes(hash), [undefined, undefined], hash);
  }
});

void test("a full reload leaves the person at no application, unless it opens one", () => {
  for (const hash of ["#settings", "#settings/browser", "#profile"])
    assert.deepEqual(openedAt(hash, false), { application: undefined, beside: false }, hash);
  assert.deepEqual(openedAt("#workspace/4", false), { application: 4, beside: false });
});
