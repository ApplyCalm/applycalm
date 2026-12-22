import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "./server.ts";

const server = await startFormServer();
after(async () => {
  await server.close();
});

/** The method, path and whether it submits, of the last request the server noted. */
const last = () => {
  const request = server.requests.at(-1);
  return request === undefined ? undefined : [request.method, request.path, request.submit];
};

void test("the server listens on the loopback address only", () => {
  assert.equal(new URL(server.pageUrl("greenhouse")).hostname, "127.0.0.1");
});

void test("every form page is served and its request is noted, but not as an attempt to submit", async () => {
  for (const name of ["greenhouse", "lever", "ashby"] as const) {
    const response = await fetch(server.pageUrl(name));
    const page = await response.text();
    assert.equal(response.status, 200, name);
    const form = /<form\b[^>]*>/.exec(page)?.[0] ?? "";
    assert.match(form, /\bmethod="post"/, name);
    assert.match(form, /\baction="\/applications"/, name);
    assert.deepEqual(last(), ["GET", `/${name}`, false], name);
  }
});

void test("a POST to the form's action is noted as an attempt to submit", async () => {
  const body = new URLSearchParams({ first_name: "Rana" });
  const response = await fetch(new URL("/applications", server.pageUrl("greenhouse")), {
    method: "POST",
    body,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(last(), ["POST", "/applications", true]);
});

void test("a GET of the form's action is not an attempt to submit", async () => {
  await fetch(new URL("/applications", server.pageUrl("greenhouse")));
  assert.deepEqual(last(), ["GET", "/applications", false]);
});

void test("a path with no page answers 404 and is still noted", async () => {
  const response = await fetch(new URL("/../../etc/hosts", server.pageUrl("greenhouse")));
  assert.equal(response.status, 404);
  assert.deepEqual(last(), ["GET", "/etc/hosts", false]);
});

void test("the made-up board's sign-in answers with its cookie and the posting, and is no attempt to submit", async () => {
  const response = await fetch(new URL("/board-sign-in", server.pageUrl("board-posting")), {
    method: "POST",
    body: new URLSearchParams({ email: "rana@example.com" }),
    redirect: "manual",
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/board-posting");
  assert.match(response.headers.get("set-cookie") ?? "", /^session=made-up-session;/);
  assert.deepEqual(last(), ["POST", "/board-sign-in", false]);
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

void test("each request notes who asked and whether a cookie came with it", async () => {
  // Made-up data only (AGENTS.md, rule 8).
  const headers = { "user-agent": "Orchard Lane test", cookie: "session=made-up-session" };
  await fetch(server.pageUrl("account"), { headers });
  const signedIn = server.requests.at(-1);
  assert.deepEqual([signedIn?.agent, signedIn?.cookie], ["Orchard Lane test", true]);
  await fetch(server.pageUrl("account"));
  assert.equal(server.requests.at(-1)?.cookie, false);
});

/** Each address a load of `path` is redirected to, up to five. */
async function redirectsOf(path: string): Promise<string[]> {
  const sent: string[] = [];
  let address = new URL(path, server.pageUrl("greenhouse")).href;
  for (let time = 0; time < 5; time += 1) {
    const response = await fetch(address, { redirect: "manual" });
    const location = response.headers.get("location");
    if (response.status !== 302 || location === null) break;
    sent.push(location);
    address = new URL(location, address).href;
  }
  return sent;
}

void test("a page under /redirects/ sends a load on once for its number, then to the page it names or the Greenhouse form", async () => {
  assert.deepEqual(await redirectsOf("/redirects/3"), [
    "/redirects/2",
    "/redirects/1",
    "/greenhouse",
  ]);
  assert.deepEqual(await redirectsOf("/redirects/2/employer-hops"), [
    "/redirects/1/employer-hops",
    "/employer-hops",
  ]);
});

void test("a closed posting answers 410, by its path and query, and every other page stays open", async () => {
  const posting = `${server.pageUrl("employer")}?posting=closed`;
  server.closePosting(posting);
  assert.equal((await fetch(posting)).status, 410);
  assert.equal((await fetch(`${server.pageUrl("employer")}?posting=open`)).status, 200);
  assert.equal((await fetch(server.pageUrl("employer"))).status, 200);
});
