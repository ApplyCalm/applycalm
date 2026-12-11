// The posting watch's one request (ARCHITECTURE §6.3): which address it goes to, and what each
// answer of a real local server counts as. Claude chose these while the owner was away (PROGRESS,
// Questions 24).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createServer as createRawServer } from "node:net";
import { after, test } from "node:test";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { answerOf, headersOf, publicLookup, requestable } from "../../src/main/posting-request.ts";

// Made-up data only (AGENTS.md, rule 8).
const asked: string[] = [];
const heard: Record<string, unknown>[] = [];
// When the connection of the last request for the page that never ends closed.
let endlessGone: Promise<void> | undefined;
let connections = 0;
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
  heard.push({ ...request.headers });
  // A page that never ends, as a site that streams.
  if (path === "/endless") {
    endlessGone = new Promise((resolve) => request.socket.once("close", () => resolve()));
    response.writeHead(200).write("<!doctype html>");
    return;
  }
  const status = ANSWERS[path] ?? 404;
  const moved = status === 302 ? { location: "/removed" } : {};
  response.writeHead(status, moved).end("<!doctype html><title>Orchard Lane</title>");
});
server.on("connection", () => {
  connections += 1;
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
    // A port the web's own requests never use, as fetch refused, and port 0, which no site has.
    "http://jobs.example.com:25/orchard-lane",
    "https://jobs.example.com:6667/orchard-lane",
    "https://jobs.example.com:0/orchard-lane",
    // A name and a password in the address, which a request would send.
    "https://rana:orchard@jobs.example.com/orchard-lane",
    "https://%zz@jobs.example.com/orchard-lane",
  ])
    assert.equal(requestable(other), undefined, other);
  assert.equal(requestable("https://jobs.example.com:8443/1"), "https://jobs.example.com:8443/1");
});

void test("the request says what Node's fetch said, with no cookie", async () => {
  const before = heard.length;
  assert.equal(await answerOf(at("/open")), "open");
  const said = heard.slice(before).map(({ host: _host, connection: _connection, ...rest }) => rest);
  assert.deepEqual(said, [
    {
      accept: "*/*",
      "accept-language": "*",
      "sec-fetch-mode": "cors",
      "user-agent": "node",
      "accept-encoding": "gzip, deflate",
    },
  ]);
});

/** The encodings the request asks `address` for. */
const encoding = (address: string) => headersOf(new URL(address))["accept-encoding"];

void test("over https the request also asks for brotli, as Node's fetch did", () => {
  assert.equal(encoding("https://jobs.example.com/orchard-lane/1"), "br, gzip, deflate");
  assert.equal(encoding("http://jobs.example.com/orchard-lane/1"), "gzip, deflate");
});

void test(
  "an answer that switches to another protocol counts as no answer, and its connection closes",
  { timeout: 5000 },
  async () => {
    let switchedGone: Promise<void> | undefined;
    const raw = createRawServer((socket) => {
      switchedGone = new Promise((resolve) => socket.once("close", () => resolve()));
      // The site keeps the connection open, so it closes only when the request closes it.
      socket.once("data", () => {
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nUpgrade: orchard\r\nConnection: Upgrade\r\n\r\n",
        );
      });
    });
    const switching = await new Promise<number>((resolve, reject) => {
      raw.once("error", reject);
      raw.listen(0, "127.0.0.1", () => {
        const address = raw.address();
        if (address === null || typeof address === "string") reject(new Error("No port"));
        else resolve(address.port);
      });
    });
    const site = `http://127.0.0.1:${String(switching)}`;
    allowLocalSites([...LOCAL, site]);
    try {
      assert.equal(await answerOf(`${site}/open`), "other");
      assert.notEqual(switchedGone, undefined);
      await switchedGone;
    } finally {
      allowLocalSites(LOCAL);
      raw.close();
    }
  },
);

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

void test("an address that is no web page's gets no request and counts as no answer", async () => {
  for (const address of [
    "about:blank",
    "data:text/html,Orchard Lane",
    "blob:null/0b1c",
    "blob:https://jobs.example.com/0b1c",
    "chrome-error://chromewebdata/",
  ])
    assert.equal(await answerOf(address), "other", address);
});

void test("a name this computer looks up to an address off the public web gets no request", async () => {
  const before = asked.length;
  assert.equal(await answerOf(`http://localhost:${String(port)}/open`), "other");
  assert.deepEqual(asked.slice(before), []);
  // Over https too, where no connection is made at all.
  const made = connections;
  assert.equal(await answerOf(`https://localhost:${String(port)}/open`), "other");
  assert.equal(connections, made);
});

/** What `publicLookup` gives for `host`, asked for every address or for one. */
const looked = (host: string, all: boolean) =>
  new Promise<{ readonly error?: string; readonly found?: unknown }>((resolve) => {
    publicLookup(host, { all }, (error, address, family) => {
      if (error !== null) resolve({ error: error.code ?? error.message });
      else resolve({ found: all ? address : [address, family] });
    });
  });

void test("the lookup gives a name's addresses only when all of them are on the public web", async () => {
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

void test(
  "a page is not read to its end, as its status is the answer, and its connection closes",
  { timeout: 5000 },
  async () => {
    const before = asked.length;
    assert.equal(await answerOf(at("/endless")), "open");
    assert.deepEqual(asked.slice(before), ["/endless"]);
    assert.notEqual(endlessGone, undefined);
    await endlessGone;
  },
);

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
  // The address is a test site's, so the request is sent and finds no one.
  const site = `http://127.0.0.1:${String(free)}`;
  allowLocalSites([...LOCAL, site]);
  try {
    assert.equal(await answerOf(`${site}/support`), "other");
  } finally {
    allowLocalSites(LOCAL);
  }
});
