// What ApplyCalm reads of a vendor tool's words, whatever pieces they come in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { signInCode, signInLink } from "@applycalm/harness-bridge/cli/sign-in";
import { wordsListener } from "../../src/main/vendor-sign-in.ts";

const PAGE = "Open https://accounts.x.ai/oauth2/device\nThen enter this code:\n\n  ABCD-1234\n\n";

function read(parts: readonly string[]) {
  const links = new Set<string | undefined>();
  const codes = new Set<string | undefined>();
  const listen = wordsListener((words) => {
    links.add(signInLink("grok", words));
    codes.add(signInCode(words));
  });
  for (const part of parts) listen(part);
  return { link: [...links].find(Boolean), code: [...codes].find(Boolean) };
}

const FOUND = { link: "https://accounts.x.ai/oauth2/device", code: "ABCD-1234" };

void test("a link and a code are read when far more words come with them in one piece", () => {
  assert.deepEqual(read([PAGE + "still waiting\n".repeat(8_000)]), FOUND);
});

void test("a link cut in two is read whole once its line is", () => {
  assert.deepEqual(read([PAGE.slice(0, 20), PAGE.slice(20)]), FOUND);
});
