import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { checkedHandler, isAppPage, type Sender } from "../../src/main/checked-handler.ts";

const Input = Schema.Struct({ name: Schema.String });
const fromApp: Sender = {
  appPageId: 3,
  senderId: 3,
  fromMainFrame: true,
  frameAddress: "applycalm://app/index.html",
};

void test("a trusted sender's valid input reaches the handler", async () => {
  const handler = checkedHandler(Input, (input) => `hello ${input.name}`);
  assert.equal(await handler(true, { name: "Lina" }), "hello Lina");
});

void test("input that does not match the schema is refused before the handler runs", async () => {
  let calls = 0;
  const handler = checkedHandler(Input, () => {
    calls += 1;
  });
  await assert.rejects(handler(true, { name: 7 }));
  await assert.rejects(handler(true, "Lina"));
  assert.equal(calls, 0);
});

void test("a sender that is not the app's own page is refused", async () => {
  let calls = 0;
  const handler = checkedHandler(Input, () => {
    calls += 1;
  });
  await assert.rejects(handler(false, { name: "Lina" }), /not the app's own page/);
  assert.equal(calls, 0);
});

void test("the app's own page, at the app's address, is the app's page", () => {
  assert.equal(isAppPage(fromApp), true);
});

void test("another page, a frame inside the page, another address or a closed window is not", () => {
  assert.equal(isAppPage({ ...fromApp, senderId: 4 }), false);
  assert.equal(isAppPage({ ...fromApp, fromMainFrame: false }), false);
  assert.equal(isAppPage({ ...fromApp, frameAddress: "https://example.com/" }), false);
  assert.equal(isAppPage({ ...fromApp, frameAddress: undefined }), false);
  assert.equal(isAppPage({ ...fromApp, appPageId: undefined }), false);
});
