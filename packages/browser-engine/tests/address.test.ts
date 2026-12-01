import assert from "node:assert/strict";
import { test } from "node:test";
import { addressToOpen } from "../src/address.ts";

const opened = (typed: string) => addressToOpen(typed)?.href;

void test("an address with http or https opens as typed", () => {
  assert.equal(opened("https://jobs.example.test/support"), "https://jobs.example.test/support");
  assert.equal(opened("http://127.0.0.1:4173/greenhouse"), "http://127.0.0.1:4173/greenhouse");
});

void test("an address with no scheme opens over https", () => {
  assert.equal(opened("jobs.example.test/support"), "https://jobs.example.test/support");
  assert.equal(opened("  jobs.example.test  "), "https://jobs.example.test/");
});

void test("no other scheme opens", () => {
  for (const typed of [
    "file:///etc/hosts",
    "javascript:alert(1)",
    "data:text/html,<p>hi</p>",
    "chrome://settings",
    "applycalm://app/index.html",
    "ftp://files.example.test/cv.pdf",
  ])
    assert.equal(opened(typed), undefined, typed);
});

void test("words that are not an address open nothing", () => {
  for (const typed of ["", "   ", "support engineer jobs", "orchard lane"])
    assert.equal(opened(typed), undefined, typed);
});

void test("an address that names a user and password opens nothing", () => {
  assert.equal(opened("https://maya:secret@jobs.example.test/"), undefined);
});
