import assert from "node:assert/strict";
import { test } from "node:test";
import { signInProgress } from "../../../../src/renderer/settings/providers/sign-in-progress.ts";
import { parseCodexSignInPage } from "../../../../src/shared/settings-info.ts";

void test("a page expiring while Settings is closed stays gone during verification", () => {
  const progress = signInProgress(null, "chatgpt");
  progress.page({ account: null, opened: true });
  progress.page(parseCodexSignInPage({ account: null, opened: null }));
  progress.answer("copied");
  const seen: unknown[] = [];
  progress.watch((notice, page) => seen.push([notice, page]));
  assert.deepEqual(seen, [["signInChecking", false]]);
});

void test("Open can finish while Settings is closed and only the latest press counts", async () => {
  const progress = signInProgress(null, "chatgpt");
  progress.page({ account: null, opened: false });
  const close = progress.watch((_, page) => assert.equal(page, true));
  const reply = Promise.withResolvers<"opened">();
  const pressed = progress.request(reply.promise, "notOpened");
  close();
  reply.resolve("opened");
  await pressed;
  const seen: string[] = [];
  progress.watch((notice) => seen.push(notice));
  const slow = Promise.withResolvers<"notOpened">();
  const opening = progress.request(slow.promise, "notOpened");
  await progress.request(Promise.resolve("copied"), "notCopied");
  slow.resolve("notOpened");
  await opening;
  assert.deepEqual(seen, ["signingInHint", "signInLinkCopied"]);
});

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
  assert.deepEqual(seen.at(-1), ["signInChecking", false]);
});

void test("Cancel replaces the failed Open notice and ignores a late Copy on reopen", async () => {
  const progress = signInProgress("work", "chatgpt");
  progress.page({ account: "work", opened: false });
  const seen: unknown[] = [];
  const close = progress.watch((notice, page) => seen.push([notice, page]));
  const reply = Promise.withResolvers<"copied">();
  const copying = progress.request(reply.promise, "notCopied");
  progress.closePage();
  close();
  reply.resolve("copied");
  await copying;
  progress.watch((notice, page) => seen.push([notice, page]));
  assert.deepEqual(seen, [
    ["signInPageNotOpened", true],
    ["signInCancelling", false],
    ["signInCancelling", false],
  ]);
});

void test("a late Cancel cannot overwrite the result before the button disappears", () => {
  const progress = signInProgress(null, "chatgpt");
  const seen: unknown[] = [];
  progress.watch((notice, page) => seen.push([notice, page]));
  progress.finish("signedInDone");
  progress.closePage();
  progress.page({ account: null, opened: false });
  assert.deepEqual(seen, [
    ["signingInHint", false],
    ["signedInDone", false],
  ]);
});

void test("a key sign-in keeps its own status and never offers a browser page", () => {
  const progress = signInProgress(null, "apiKey");
  progress.page({ account: null, opened: true });
  const seen: unknown[] = [];
  progress.watch((notice, page) => seen.push([notice, page]));
  assert.deepEqual(seen, [["signingInKeyHint", false]]);
});
