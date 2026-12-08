// The posting watch's one request (ARCHITECTURE §6.3): which address it goes to, and what each
// answer of a real local server counts as. Claude chose these while the owner was away (PROGRESS,
// Questions 24).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, test } from "node:test";
import { answerOf, requestable } from "../../src/main/posting-request.ts";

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
  const status = ANSWERS[path] ?? 404;
  const moved = status === 302 ? { location: "/removed" } : {};
  response.writeHead(status, moved).end("<!doctype html><title>Orchard Lane</title>");
});
const port = await listen(server);
after(() => {
  server.closeAllConnections();
  server.close();
});
const at = (path: string) => `http://127.0.0.1:${String(port)}${path}`;

void test("the request goes to the job's address only on the web, on LinkedIn or Indeed as on any site", () => {
  for (const address of [
    "https://jobs.example.com/orchard-lane/1",
    "http://127.0.0.1:8080/support",
    "https://www.linkedin.com/jobs/view/4012345678",
    "https://uk.indeed.com/viewjob?jk=1a2b3c",
  ])
    assert.equal(requestable(address), address, address);
  for (const other of ["file:///Users/rana/cv.pdf", "mailto:jobs@example.com", "not an address"])
    assert.equal(requestable(other), undefined, other);
});

void test("a 404 or a 410 counts as closed, and a page that opens as open", async () => {
  assert.equal(await answerOf(at("/removed")), "closed");
  assert.equal(await answerOf(at("/gone")), "closed");
  assert.equal(await answerOf(at("/open")), "open");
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
