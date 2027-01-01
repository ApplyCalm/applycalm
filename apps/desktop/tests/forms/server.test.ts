import assert from "node:assert/strict";
import { once } from "node:events";
import { connect } from "node:net";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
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

void test("the Greenhouse, Lever and Ashby pages are served and noted, but not as an attempt to submit", async () => {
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

void test("each server leaves its own first form at /sent/second with no answer", async () => {
  for (const name of ["one server", "another"]) {
    const own = await startFormServer();
    const send = async () => {
      const form = new URL("/sent/second", own.pageUrl("greenhouse"));
      return (await fetch(form, { method: "POST" })).status;
    };
    let ended = "still waits";
    const first = send().then(
      (status) => void (ended = String(status)),
      () => void (ended = "no answer"),
    );
    try {
      while (own.requests.length === 0) {
        assert.equal(ended, "still waits", name);
        await setImmediate();
      }
      assert.equal(own.requests.length, 1, name);
      assert.equal(await send(), 200, name);
      assert.equal(ended, "still waits", name);
    } finally {
      await own.close();
    }
    await first;
    assert.equal(ended, "no answer", name);
  }
});

void test("a held download whose reader went away ends as it is let go", async () => {
  const own = await startFormServer();
  try {
    const { port } = new URL(own.pageUrl("greenhouse"));
    const reader = connect(Number(port), "127.0.0.1");
    reader.write("GET /held.bin HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
    await own.heldAsked;
    reader.end();
    await once(reader, "close");
    assert.equal(await own.letHeldGo(), false);
  } finally {
    await own.close();
  }
});
