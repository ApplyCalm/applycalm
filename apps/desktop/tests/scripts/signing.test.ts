import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { signingOf, withKeyFile } from "../../scripts/signing.ts";

const MAC = {
  CSC_LINK: "made-up",
  CSC_KEY_PASSWORD: "made-up",
  APPLE_API_KEY: "made-up",
  APPLE_API_KEY_ID: "made-up",
  APPLE_API_ISSUER: "made-up",
};
const WINDOWS = {
  AZURE_TENANT_ID: "made-up",
  AZURE_CLIENT_ID: "made-up",
  AZURE_CLIENT_SECRET: "made-up",
  AZURE_SIGNING_ENDPOINT: "https://signing.example",
  AZURE_SIGNING_ACCOUNT: "example-account",
  AZURE_SIGNING_PROFILE: "example-profile",
  AZURE_SIGNING_PUBLISHER: "Example Publisher",
};

void test("a build signs once every secret of its system is set", () => {
  assert.deepEqual(signingOf("mac", MAC), { signed: true });
  assert.deepEqual(signingOf("windows", WINDOWS), {
    signed: true,
    azure: {
      endpoint: "https://signing.example",
      codeSigningAccountName: "example-account",
      certificateProfileName: "example-profile",
      publisherName: "Example Publisher",
    },
  });
});

void test("a build with none of them is unsigned, as GitHub gives a missing secret as nothing", () => {
  const empty = Object.fromEntries(Object.keys(MAC).map((name) => [name, ""]));
  assert.deepEqual(signingOf("mac", {}), { signed: false });
  assert.deepEqual(signingOf("mac", empty), { signed: false });
  assert.deepEqual(signingOf("windows", MAC), { signed: false });
  assert.deepEqual(signingOf(undefined, MAC), { signed: false });
});

void test("a build with only some of them stops and names the rest", () => {
  assert.throws(
    () => signingOf("mac", { ...MAC, APPLE_API_ISSUER: "", CSC_LINK: undefined }),
    /CSC_LINK, APPLE_API_ISSUER/,
  );
});

void test("Apple's key reaches the tool as a file only its owner reads, gone afterwards", async () => {
  const env: NodeJS.ProcessEnv = { APPLE_API_KEY: "-----BEGIN MADE-UP KEY-----\nmade-up\n" };
  let file = "";
  await withKeyFile(env, async () => {
    file = env["APPLE_API_KEY"] ?? "";
    assert.equal(readFileSync(file, "utf8"), "-----BEGIN MADE-UP KEY-----\nmade-up\n");
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  });
  assert.equal(existsSync(file), false);
});

void test("the key's file is gone after a build that failed too", async () => {
  const env: NodeJS.ProcessEnv = { APPLE_API_KEY: "-----BEGIN MADE-UP KEY-----\nmade-up\n" };
  let file = "";
  const failing = withKeyFile(env, async () => {
    file = env["APPLE_API_KEY"] ?? "";
    throw new Error("the pack failed");
  });
  await assert.rejects(failing, /the pack failed/);
  assert.equal(existsSync(file), false);
});

void test("a path to the key is used as it is", async () => {
  const env: NodeJS.ProcessEnv = { APPLE_API_KEY: "/keys/example.p8" };
  await withKeyFile(env, async () => {
    assert.equal(env["APPLE_API_KEY"], "/keys/example.p8");
  });
});
