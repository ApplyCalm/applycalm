import assert from "node:assert/strict";
import { test } from "node:test";
import { signInProgress } from "../../../../src/renderer/settings/providers/sign-in-progress.ts";

void test("the sign-in page can arrive while Settings is closed", () => {
  const progress = signInProgress("work", "chatgpt");
  const first: string[] = [];
  const close = progress.watch((notice) => first.push(notice));
  close();
  progress.page({ account: "work", opened: false });
  assert.deepEqual(first, ["signingInHint"]);
  const reopened: unknown[] = [];
  progress.watch((notice, page) => reopened.push([notice, page]));
  assert.deepEqual(reopened, [["signInPageNotOpened", true]]);
});

void test("only the signing account keeps its browser controls until cancellation", () => {
  const progress = signInProgress(null, "chatgpt");
  const seen: boolean[] = [];
  const close = progress.watch((_, page) => seen.push(page));
  progress.page({ account: "other", opened: true });
  progress.page({ account: null, opened: true });
  close();
  progress.watch((_, page) => seen.push(page));
  progress.closePage();
  progress.page({ account: null, opened: true });
  assert.deepEqual(seen, [false, true, true, false]);
});

void test("after Open succeeds, reopening Settings leaves the old browser failure behind", () => {
  const progress = signInProgress(null, "chatgpt");
  progress.page({ account: null, opened: false });
  progress.answer("opened");
  const seen: unknown[] = [];
  progress.watch((notice, page) => seen.push([notice, page]));
  assert.deepEqual(seen, [["signingInHint", true]]);
  progress.answer("ended");
  progress.answer("notOpened");
  assert.deepEqual(seen.at(-1), ["signingInHint", false]);
});

void test("a key sign-in keeps its own status and never offers a browser page", () => {
  const progress = signInProgress(null, "apiKey");
  progress.page({ account: null, opened: true });
  const seen: unknown[] = [];
  progress.watch((notice, page) => seen.push([notice, page]));
  assert.deepEqual(seen, [["signingInKeyHint", false]]);
});
