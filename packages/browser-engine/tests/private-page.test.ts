// The pages whose list no agent reads (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPrivatePage } from "../src/private-page.ts";

const at = (path: string) => `https://jobs.example.com${path}`;

void test("messages, network and account pages are not read, on any site and in any language", () => {
  for (const path of [
    "/messaging/thread/2/",
    "/messages",
    "/inbox?x=1",
    "/mynetwork/",
    "/notifications/",
    "/account/security",
    "/settings",
    "/en/user/profile/edit",
    "/login",
    "/%D8%A7%D9%84%D8%B1%D8%B3%D8%A7%D8%A6%D9%84",
  ])
    assert.ok(isPrivatePage(at(path)), path);
  assert.ok(isPrivatePage("https://mail.example.com/"));
  assert.ok(isPrivatePage("https://accounts.example.com/x"));
  for (const path of [
    "/jobs/search?keywords=network%20engineer",
    "/jobs/network-engineer",
    "/careers/account-manager",
    "/",
    "/message-in-a-bottle-ltd/jobs",
  ])
    assert.ok(!isPrivatePage(at(path)), path);
});
