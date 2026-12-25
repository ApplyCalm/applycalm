// The posting watch's one request (ARCHITECTURE §6.3): which address it goes to, and what each
// answer of a real local server counts as. Claude chose these while the owner was away (PROGRESS,
// Questions 24).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createServer as createRawServer, type Server as RawServer, type Socket } from "node:net";
import { after, test } from "node:test";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import {
  answerOf,
  type ClosedSigns,
  headersOf,
  publicLookup,
  requestable,
} from "../../src/main/posting-request.ts";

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
  "/jobs/1": 302,
  "/jobs/2": 302,
  "/jobs/3": 302,
  "/jobs/4": 302,
  "/jobs/5": 302,
  "/new/2": 302,
  "/new/3": 200,
  "/new/4": 302,
  "/says-closed": 200,
  "/script-says-closed": 200,
  "/template-says-closed": 200,
  "/hidden-says-closed": 200,
  "/after-hidden-says-closed": 200,
  "/after-icon-says-closed": 200,
  "/after-script-says-closed": 200,
  "/hidden-icon-says-closed": 200,
};
// Where each page that moved points to.
const MOVES: Readonly<Record<string, string>> = {
  "/jobs/1": "/orchard-lane?error=true",
  "/jobs/2": "/new/2",
  "/new/2": "/orchard-lane?error=true",
  "/jobs/3": "/new/3",
  "/jobs/4": "/new/4",
  "/new/4": "/new/4",
  "/jobs/5": "/elsewhere",
};
const PAGES: Readonly<Record<string, string>> = {
  "/says-closed": "<h1>This job is <b>no longer</b>\n open</h1>",
  "/script-says-closed":
    "<script>const words = 'This job is no longer open'</script><h1>Apply</h1>",
  "/template-says-closed":
    "<template><div><p>This job is</p> no longer open</div></template><!-- <b>no longer open</b> --><noscript>no longer open</noscript><h1>Apply</h1>",
  "/hidden-says-closed":
    '<div class="notice" hidden><div>This job</div><br><img src="a.png"> is no longer open</div><p style="color: red; display: none">no longer open</p><p hidden>no longer open<p style="DISPLAY:NONE">no longer open</p><h1>Apply</h1>',
  "/after-hidden-says-closed":
    '<div hidden><div>Saved</div><input></div><img hidden src="b.png"><p data-hidden="no" title="a > b hidden">This job is no longer open</p>',
  "/after-icon-says-closed":
    '<svg><g style="display:none"><g/><path hidden d="M0 0"/></g><path style="display:none" d="M0 0" /></svg><svg hidden/><p>This job is no longer open</p>',
  "/after-script-says-closed":
    "<script>const opens = '<!--'</script><p>This job is no longer open</p>",
  // Outside a drawing, a "/" at the end of a tag closes nothing.
  "/hidden-icon-says-closed":
    "<svg><path/></svg><div hidden/>This job is no longer open</div><h1>Apply</h1>",
};

function listen(server: Server | RawServer): Promise<number> {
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
  const moved = status === 302 ? { location: MOVES[path] ?? "/removed" } : {};
  response
    .writeHead(status, moved)
    .end(`<!doctype html><title>Orchard Lane</title>${PAGES[path] ?? ""}`);
});
server.on("connection", () => {
  connections += 1;
});
const port = await listen(server);
// A site that switches to another protocol and keeps the connection open, so it closes only when
// the request closes it. The connections are kept, so a test that fails still ends.
const switchedSockets: Socket[] = [];
let switchedGone: Promise<void> | undefined;
const switching = createRawServer((socket) => {
  switchedSockets.push(socket);
  switchedGone = new Promise((resolve) => socket.once("close", () => resolve()));
  socket.once("data", () => {
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: orchard\r\nConnection: Upgrade\r\n\r\n",
    );
  });
});
const switchingAt = `http://127.0.0.1:${String(await listen(switching))}`;
// These servers are on this computer, so they answer as a test build's own sites.
const LOCAL = [`http://127.0.0.1:${String(port)}`, switchingAt];
allowLocalSites(LOCAL);
after(() => {
  server.closeAllConnections();
  server.close();
  for (const socket of switchedSockets) socket.destroy();
  switching.close();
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

void test("the request says what Node's fetch said, with no cookie, and asks the site to close the connection", async () => {
  const before = heard.length;
  assert.equal(await answerOf(at("/open")), "open");
  const said = heard.slice(before).map(({ host: _host, ...rest }) => rest);
  assert.deepEqual(said, [
    {
      accept: "*/*",
      "accept-language": "*",
      "sec-fetch-mode": "cors",
      "user-agent": "node",
      "accept-encoding": "gzip, deflate",
      connection: "close",
    },
  ]);
});

/** The encodings the request asks `address` for. */
const encoding = (address: string) => headersOf(new URL(address))["accept-encoding"];

void test("the headers given to an https request also ask for brotli, as Node's fetch did", () => {
  assert.equal(encoding("https://jobs.example.com/orchard-lane/1"), "br, gzip, deflate");
  assert.equal(encoding("http://jobs.example.com/orchard-lane/1"), "gzip, deflate");
});

void test(
  "an answer that switches to another protocol counts as no answer, and its connection closes",
  { timeout: 5000 },
  async () => {
    assert.equal(await answerOf(`${switchingAt}/open`), undefined);
    assert.notEqual(switchedGone, undefined);
    await switchedGone;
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
  assert.equal(await answerOf(`http://localhost:${String(port)}/open`), undefined);
  assert.deepEqual(asked.slice(before), []);
  // Over https too, where no connection is made at all.
  const made = connections;
  assert.equal(await answerOf(`https://localhost:${String(port)}/open`), undefined);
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

void test("the lookup gives a public address, and refuses a name on this computer, asked for one address or all", async () => {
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

/** A made-up system's playbook, on this server's own pages. */
const signsOf = (posting_closed: ClosedSigns["posting_closed"]): ClosedSigns => ({
  url_patterns: ["127.0.0.1:*/jobs/*", "127.0.0.1:*/new/*"],
  posting_closed,
});
const BACK_TO_LIST = signsOf([{ redirect: "127.0.0.1:*/orchard-lane?error=true" }]);

void test("a redirect the playbook names as closed counts as closed, on that site alone", async () => {
  assert.equal(await answerOf(at("/jobs/1"), BACK_TO_LIST), "closed");
  assert.equal(await answerOf(at("/jobs/1")), "other");
  assert.equal(await answerOf(at("/moved"), BACK_TO_LIST), "other");
});

void test("one move between the system's own addresses is followed, and no other", async () => {
  assert.equal(await answerOf(at("/jobs/2"), BACK_TO_LIST), "closed");
  assert.equal(await answerOf(at("/jobs/3"), BACK_TO_LIST), "open");
  const before = asked.length;
  assert.equal(await answerOf(at("/jobs/4"), BACK_TO_LIST), "other");
  assert.equal(await answerOf(at("/jobs/5"), BACK_TO_LIST), "other");
  assert.deepEqual(asked.slice(before), ["/jobs/4", "/new/4", "/jobs/5"]);
});

void test("a status the playbook names counts as closed", async () => {
  assert.equal(await answerOf(at("/refused"), signsOf([{ status: 403 }])), "closed");
  assert.equal(await answerOf(at("/open"), signsOf([{ status: 403 }])), "open");
});

void test("words the playbook names count as closed when the page shows them, and not in its script", async () => {
  const signs = signsOf([{ text: "no longer open" }]);
  assert.equal(await answerOf(at("/says-closed"), signs), "closed");
  assert.equal(await answerOf(at("/script-says-closed"), signs), "open");
  assert.equal(await answerOf(at("/says-closed")), "open");
});

void test("words the page only keeps hidden do not count as closed", async () => {
  const signs = signsOf([{ text: "no longer open" }]);
  assert.equal(await answerOf(at("/template-says-closed"), signs), "open");
  assert.equal(await answerOf(at("/hidden-says-closed"), signs), "open");
  assert.equal(await answerOf(at("/after-hidden-says-closed"), signs), "closed");
  assert.equal(await answerOf(at("/after-icon-says-closed"), signs), "closed", "icon");
  assert.equal(await answerOf(at("/hidden-icon-says-closed"), signs), "open", "no icon");
  assert.equal(await answerOf(at("/after-script-says-closed"), signs), "closed", "script");
});

void test("a site that cannot be reached counts as no answer", async () => {
  const closed = createServer();
  const free = await listen(closed);
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  // The address is a test site's, so the request is sent and finds no one.
  const site = `http://127.0.0.1:${String(free)}`;
  allowLocalSites([...LOCAL, site]);
  try {
    assert.equal(await answerOf(`${site}/support`), undefined);
  } finally {
    allowLocalSites(LOCAL);
  }
});
