// What ApplyCalm starts to sign a person in, and the link and the code it reads from the tool's words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cliProviders } from "../../src/cli/provider.ts";
import {
  signInArgs,
  signInCode,
  signInEnv,
  signInLink,
  signOutArgs,
} from "../../src/cli/sign-in.ts";

void test("each tool signs in and out with its vendor's own command", () => {
  assert.deepEqual(
    cliProviders.map((provider) => [provider, signInArgs(provider), signOutArgs(provider)]),
    [
      ["claude", ["auth", "login"], ["auth", "logout"]],
      ["antigravity", ["login"], ["logout"]],
      ["grok", ["login", "--device-auth"], ["logout"]],
      ["kiro", ["login"], ["logout"]],
    ],
  );
  assert.deepEqual(signInArgs("claude", "console"), ["auth", "login", "--console"]);
  assert.deepEqual(signInArgs("claude", "sso"), ["auth", "login", "--sso"]);
  assert.deepEqual(signInArgs("kiro", "sso"), ["login"]);
});

void test("the tool gets the folder of its sign-in and the desktop, and no key of the shell", () => {
  const env = {
    PATH: "/bin",
    CLAUDE_CONFIG_DIR: "/sample/claude",
    GROK_HOME: "/sample/grok",
    DISPLAY: ":0",
    OPENAI_API_KEY: "sample",
  };
  assert.deepEqual(signInEnv("claude", env), {
    PATH: "/bin",
    CLAUDE_CONFIG_DIR: "/sample/claude",
    DISPLAY: ":0",
  });
  assert.deepEqual(signInEnv("grok", env), {
    PATH: "/bin",
    GROK_HOME: "/sample/grok",
    DISPLAY: ":0",
  });
});

void test("a link is read without the sentence's full stop", () => {
  const page = "https://claude.com/cai/oauth/authorize?code=true&state=sample";
  assert.equal(signInLink("claude", `If the browser didn't open, visit: ${page}`), page);
  assert.equal(signInLink("claude", `Visit ${page}.`), page);
  assert.equal(signInLink("claude", `"(Visit ${page})"${"!".repeat(100_000)}`), page);
  assert.equal(
    signInLink("grok", `Open (https://accounts.x.ai/device).`),
    "https://accounts.x.ai/device",
  );
});

void test("a link to a site the vendor does not sign people in on is left out", () => {
  for (const link of [
    "https://claude.com.sample.example/oauth",
    "https://notclaude.com/oauth",
    "http://claude.com/oauth",
    "https://person@claude.com/oauth",
    "https://claude.com:8443/oauth",
    "https://claude.com/" + "a".repeat(17_000),
  ])
    assert.equal(signInLink("claude", link), undefined, link);
  const good = "https://accounts.google.com/o/oauth2/v2/auth?state=sample";
  assert.equal(signInLink("antigravity", `https://docs.sample.example/help ${good}`), good);
});

void test("a code is read from the line after the words that ask for it, or from their own line", () => {
  assert.equal(signInCode("Then enter this code:\n\n    ABCD-1234\n\nWaiting"), "ABCD-1234");
  assert.equal(signInCode("Code: WXYZ9876\n"), "WXYZ9876");
  assert.equal(signInCode("Only continue with a code you requested.\n"), undefined);
  assert.equal(signInCode("Paste the code here: \nDone\n"), undefined);
});
