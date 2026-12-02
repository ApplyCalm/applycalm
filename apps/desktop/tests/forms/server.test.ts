import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "./server.ts";

const server = await startFormServer();
after(async () => {
  await server.close();
});

void test("the server listens on the loopback address only", () => {
  assert.equal(new URL(server.pageUrl("greenhouse")).hostname, "127.0.0.1");
});

void test("a page is served and its request is noted, but not as an attempt to submit", async () => {
  const response = await fetch(server.pageUrl("greenhouse"));
  const page = await response.text();
  assert.equal(response.status, 200);
  const form = /<form\b[^>]*>/.exec(page)?.[0] ?? "";
  assert.match(form, /\bmethod="post"/);
  assert.match(form, /\baction="\/applications"/);
  assert.deepEqual(server.requests.at(-1), { method: "GET", path: "/greenhouse", submit: false });
});

void test("a POST to the form's action is noted as an attempt to submit", async () => {
  const body = new URLSearchParams({ first_name: "Rana" });
  const response = await fetch(new URL("/applications", server.pageUrl("greenhouse")), {
    method: "POST",
    body,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/applications", submit: true });
});

void test("a GET of the form's action is not an attempt to submit", async () => {
  await fetch(new URL("/applications", server.pageUrl("greenhouse")));
  assert.deepEqual(server.requests.at(-1), { method: "GET", path: "/applications", submit: false });
});

void test("a path with no page answers 404 and is still noted", async () => {
  const response = await fetch(new URL("/../../etc/hosts", server.pageUrl("greenhouse")));
  assert.equal(response.status, 404);
  assert.deepEqual(server.requests.at(-1), { method: "GET", path: "/etc/hosts", submit: false });
});

void test("the pages for signing in and for links are served, and none is a form", async () => {
  for (const page of ["sign-in", "account", "popups"] as const) {
    const response = await fetch(server.pageUrl(page));
    assert.equal(response.status, 200, page);
    assert.doesNotMatch(await response.text(), /<form\b/, page);
  }
});

void test("the employer's page holds the application form in a frame from another site", async () => {
  const response = await fetch(server.pageUrl("employer"));
  const page = await response.text();
  assert.equal(response.status, 200);
  assert.doesNotMatch(page, /<form\b/);
  const frame = /<iframe\b[^>]*\bsrc="([^"]+)"/.exec(page)?.[1] ?? "";
  const board = new URL(frame);
  const employer = new URL(server.pageUrl("employer"));
  assert.equal(board.hostname, "localhost");
  assert.equal(board.port, employer.port);
  assert.equal(board.pathname, "/greenhouse");
});
