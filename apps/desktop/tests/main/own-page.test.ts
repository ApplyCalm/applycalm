// Which pages the delete of an application closes (T3_FEATURES §2). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnPage } from "../../src/main/own-page.ts";

const BOARD = "https://jobs.example.com/orchard-lane/4021";

void test("a job's own page is its address, whatever the site added to it", () => {
  for (const page of [
    BOARD,
    `${BOARD}/`,
    `${BOARD}?utm_source=letter#apply`,
    `${BOARD}/apply`,
    `${BOARD}/thanks?ref=9`,
  ])
    assert.equal(isOwnPage(page, ["https://other.example/1", BOARD]), true, page);
});

void test("another job, a list of jobs and another site are not the job's own page", () => {
  for (const page of [
    "https://jobs.example.com/orchard-lane/40215",
    "https://jobs.example.com/orchard-lane/5000",
    "https://jobs.example.com/orchard-lane",
    "https://jobs.example.com/",
    "https://mail.example.com/orchard-lane/4021",
    "http://jobs.example.com:8080/orchard-lane/4021",
    "about:blank",
    "",
  ])
    assert.equal(isOwnPage(page, [BOARD]), false, page);
  assert.equal(isOwnPage(BOARD, []), false);
});

void test("a job named by its query or its hash is told from the others on the same path", () => {
  const listed = "https://careers.orchard.example/jobs?gh_jid=77&utm_source=letter";
  assert.equal(isOwnPage("https://careers.orchard.example/jobs?gh_jid=77", [listed]), true);
  assert.equal(isOwnPage("https://careers.orchard.example/jobs?gh_jid=78", [listed]), false);
  assert.equal(isOwnPage("https://careers.orchard.example/jobs", [listed]), false);
  const routed = "https://careers.orchard.example/#/jobs/77";
  assert.equal(isOwnPage("https://careers.orchard.example/#/jobs/77", [routed]), true);
  assert.equal(isOwnPage("https://careers.orchard.example/#/jobs/78", [routed]), false);
});

void test("a page under a path that names no one job may be another job's", () => {
  const all = "https://careers.orchard.example/apply";
  assert.equal(isOwnPage("https://careers.orchard.example/apply", [all]), true);
  assert.equal(isOwnPage("https://careers.orchard.example/apply/baker", [all]), false);
});
