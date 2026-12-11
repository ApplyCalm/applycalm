// The posting watch's one request (ARCHITECTURE §6.3): which address it goes to, and what each
// answer of a real local server counts as. Claude chose these while the owner was away (PROGRESS,
// Questions 24).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, test } from "node:test";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { answerOf, publicLookup, requestable } from "../../src/main/posting-request.ts";

// Made-up data only (AGENTS.md, rule 8).
const asked: string[] = [];
const ANSWERS: Readonly<Record<string, number>> = {
  "/open": 200,
  "/removed": 404,
  "/gone": 410,
  "/moved": 302,
  "/broken": 500,
  "/refused": 403,
  "/limited": 429,
  // LinkedIn's answer to a request it takes for a program's.
  "/denied": 999,
};

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(address.port);
    });
  });
}

const server = createServer((request, response) => {
  const path = request.url ?? "/";
  asked.push(path);
  // A page that never ends, as a site that streams.
  if (path === "/endless") {
    response.writeHead(200).write("<!doctype html>");
    return;
  }
  const status = ANSWERS[path] ?? 404;
  const moved = status === 302 ? { location: "/removed" } : {};
  response.writeHead(status, moved).end("<!doctype html><title>Orchard Lane</title>");
});
const port = await listen(server);
// This server is on this computer, so it answers as a test build's own site.
const LOCAL = [`http://127.0.0.1:${String(port)}`];
allowLocalSites(LOCAL);
after(() => {
  server.closeAllConnections();
  server.close();
});
const at = (path: string) => `http://127.0.0.1:${String(port)}${path}`;

void test("the request goes to the job's address only on the public web, on LinkedIn or Indeed as on any site", () => {
  for (const address of [
    "https://jobs.example.com/orchard-lane/1",
    "https://www.linkedin.com/jobs/view/4012345678",
    "https://uk.indeed.com/viewjob?jk=1a2b3c",
    "http://8.8.8.8/orchard-lane",
    at("/open"),
  ])
    assert.equal(requestable(address), address, address);
  for (const other of [
    "file:///Users/rana/cv.pdf",
    "mailto:jobs@example.com",
    "not an address",
    "http://127.0.0.1:8080/support",
    "http://192.168.1.20/openings",
    "http://10.20.30.40/openings",
    "http://[::1]:8080/openings",
    "http://[fd12:3456::7]/openings",
  ])
    assert.equal(requestable(other), undefined, other);
});

void test("an address on this computer that is no test site's gets no request", async () => {
  allowLocalSites([]);
  const before = asked.length;
  try {
    assert.equal(await answerOf(at("/open")), "other");
  } finally {
    allowLocalSites(LOCAL);
  }
  assert.deepEqual(asked.slice(before), []);
});

void test("a name this computer looks up to an address off the public web gets no request", async () => {
  const before = asked.length;
  assert.equal(await answerOf(`http://localhost:${String(port)}/open`), "other");
  assert.deepEqual(asked.slice(before), []);
});

/** What `publicLookup` gives for `host`, asked for every address or for one. */
const looked = (host: string, all: boolean) =>
  new Promise<{ readonly error?: string; readonly found?: unknown }>((resolve) => {
    publicLookup(host, { all }, (error, address, family) => {
      if (error !== null) resolve({ error: error.code ?? error.message });
      else resolve({ found: all ? address : [address, family] });
    });
  });

void test("the request connects only to the addresses the lookup found on the public web", async () => {
  assert.deepEqual(await looked("8.8.8.8", true), { found: [{ address: "8.8.8.8", family: 4 }] });
  assert.deepEqual(await looked("8.8.8.8", false), { found: ["8.8.8.8", 4] });
  assert.deepEqual(await looked("localhost", true), { error: "ERR_NOT_PUBLIC" });
  assert.deepEqual(await looked("localhost", false), { error: "ERR_NOT_PUBLIC" });
});

void test("a 404 or a 410 counts as closed, and a page that opens as open", async () => {
  assert.equal(await answerOf(at("/removed")), "closed");
  assert.equal(await answerOf(at("/gone")), "closed");
  assert.equal(await answerOf(at("/open")), "open");
});

void test("a page is not read to its end, as its status is the answer", async () => {
  assert.equal(await answerOf(at("/endless")), "open");
});

void test("any other answer counts as no answer, and a redirect is not followed", async () => {
  const before = asked.length;
  assert.equal(await answerOf(at("/moved")), "other");
  assert.deepEqual(asked.slice(before), ["/moved"]);
  assert.equal(await answerOf(at("/broken")), "other");
  assert.equal(await answerOf(at("/refused")), "other");
  assert.equal(await answerOf(at("/limited")), "other");
  assert.equal(await answerOf(at("/denied")), "other");
});

void test("a site that cannot be reached counts as no answer", async () => {
  const closed = createServer();
  const free = await listen(closed);
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  assert.equal(await answerOf(`http://127.0.0.1:${String(free)}/support`), "other");
});
