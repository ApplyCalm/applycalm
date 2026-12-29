// The endpoint for the person's agents outside ApplyCalm: who it answers, and its two tools
// (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { request } from "node:http";
import { connect as connectTo, createServer } from "node:net";
import { test } from "node:test";
import { Redacted, Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import type { OutsideCalls, OutsideCame } from "../../src/tools/outside.ts";
import {
  BODY_MOST,
  type OutsideServer,
  serveOutside,
  TOKEN_LENGTH,
} from "../../src/tools/outside-server.ts";

// Made-up data only (AGENTS.md, rule 8).
const KEY = "k".repeat(TOKEN_LENGTH);
const JOB = { company: "Harbor Grid", role: "Designer" };
const LIST = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
const Called = Schema.Struct({
  isError: Schema.optionalKey(Schema.Boolean),
  structuredContent: Schema.optionalKey(Schema.Unknown),
});
const Tools = Schema.Struct({
  tools: Schema.Array(Schema.Struct({ name: Schema.String, inputSchema: Schema.Unknown })),
});

interface Heard {
  readonly calls: unknown[];
  readonly failed: unknown[];
  came: OutsideCame;
  /** What the app does before it answers. */
  first: () => Promise<void>;
}

/** The endpoint on a free port, with an app that answers `heard.came`. */
async function served(
  body: (server: OutsideServer, heard: Heard) => Promise<void>,
  calls: Partial<OutsideCalls> = {},
) {
  const heard: Heard = {
    calls: [],
    failed: [],
    came: { proposal: 1, state: "waitsForYes" },
    first: async () => {},
  };
  const answer = async (call: unknown) => {
    heard.calls.push(call);
    await heard.first();
    return heard.came;
  };
  const server = await opened({
    propose: (job) => answer(job),
    stateOf: (proposal) => answer(proposal),
    failed: (error) => heard.failed.push(error),
    ...calls,
  });
  try {
    await body(server, heard);
  } finally {
    await server.stop();
  }
}

async function opened(calls: OutsideCalls): Promise<OutsideServer> {
  for (;;) {
    const port = randomInt(20_000, 32_000);
    const server = await serveOutside({ port, token: Redacted.make(KEY), calls });
    if (server !== "taken") return server;
  }
}

const noCall = () => assert.fail("no call");
const portOf = ({ url }: OutsideServer) => Number(new URL(url).port);
const address = ({ url }: OutsideServer) => ({ url, authorization: `Bearer ${KEY}` });

interface Asked {
  readonly path?: string;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** The answer to one request, with headers `fetch` would not let a caller write. */
async function answerTo(server: OutsideServer, asked: Asked = {}) {
  const { path = "/mcp", method = "POST", body = LIST, headers = {} } = asked;
  const sent = request({
    host: "127.0.0.1",
    port: portOf(server),
    path,
    method,
    headers: {
      host: `127.0.0.1:${portOf(server)}`,
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
  });
  const came = once(sent, "response");
  sent.end(body);
  const [response] = await came;
  let text = "";
  for await (const part of response) text += String(part);
  return { status: response.statusCode, headers: response.headers, text };
}

async function callTool(server: OutsideServer, name: string, args: object) {
  const { call } = await connect(address(server));
  const reply = await call("tools/call", { name, arguments: args });
  if (reply.result === undefined) return { refused: reply.error?.message ?? "" };
  const { isError, structuredContent } = Schema.decodeUnknownSync(Called)(reply.result);
  return isError === true ? { refused: JSON.stringify(reply.result) } : { said: structuredContent };
}

void test("an agent with the key gets two tools, and nothing of the browser, the profile or the answers", () =>
  served(async (server) => {
    const { call } = await connect(address(server));
    const { tools } = Schema.decodeUnknownSync(Tools)((await call("tools/list", {})).result);
    assert.deepEqual(
      tools.map(({ name }) => name),
      ["ac_application_propose", "ac_application_state"],
    );
  }));

void test("only this computer's own address is answered, so no web page reaches it through a name of its own", () =>
  served(async (server) => {
    const port = portOf(server);
    for (const host of [
      `rebound.example:${port}`,
      "127.0.0.1",
      `127.0.0.1:${port + 1}`,
      `127.0.0.1.rebound.example:${port}`,
      `[::1]:${port}`,
      `0.0.0.0:${port}`,
    ])
      assert.equal((await answerTo(server, { headers: { host } })).status, 403, host);
    // The key opens it under its own names alone. A session is asked for only after that.
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `LOCALHOST:${port}`])
      assert.notEqual((await answerTo(server, { headers: { host } })).status, 403, host);
  }));

void test("a request that names a web page is refused before its key is looked at", () =>
  served(async (server) => {
    for (const origin of ["https://jobs.example", "null", `http://127.0.0.1:${portOf(server)}`])
      for (const authorization of [`Bearer ${KEY}`, "Bearer wrong"]) {
        const { status, headers } = await answerTo(server, { headers: { origin, authorization } });
        assert.equal(status, 403);
        assert.equal(headers["access-control-allow-origin"], undefined);
      }
    const asks = { origin: "https://jobs.example", "access-control-request-method": "POST" };
    const asked = await answerTo(server, { method: "OPTIONS", body: "", headers: asks });
    assert.deepEqual(
      [asked.status, asked.headers["access-control-allow-origin"]],
      [403, undefined],
    );
  }));

void test("a wrong, short, long or missing key opens nothing", () =>
  served(async (server, { calls }) => {
    for (const authorization of ["", KEY, `Basic ${KEY}`, `Bearer ${KEY}x`, "Bearer ", "Bearer ك"])
      assert.equal(
        (await answerTo(server, { headers: { authorization: encodeURI(authorization) } })).status,
        401,
        authorization,
      );
    assert.equal((await answerTo(server, { path: "/" })).status, 404);
    assert.equal(
      (await answerTo(server, { path: "/.well-known/oauth-protected-resource" })).status,
      404,
    );
    assert.deepEqual(calls, []);
  }));

void test("a body past the limit is refused, and the endpoint goes on", () =>
  served(async (server) => {
    const big = { body: "x".repeat(BODY_MOST + 1) };
    assert.equal((await answerTo(server, big)).status, 413);
    assert.notEqual((await answerTo(server)).status, 413);
  }));

void test("a proposal reaches the app with plain names, and tells its number and how it stands", () =>
  served(async (server, heard) => {
    const asked = { company: "Harbor\nGrid", role: "Designer", link: "https://harbor.example/7" };
    assert.deepEqual(await callTool(server, "ac_application_propose", asked), {
      said: { proposal: 1, state: "waitsForYes" },
    });
    assert.deepEqual(heard.calls, [{ ...asked, company: "Harbor Grid" }]);
    heard.came = { proposal: 1, state: "needs_you" };
    assert.deepEqual(await callTool(server, "ac_application_state", { proposal: 1 }), {
      said: { proposal: 1, state: "needs_you" },
    });
    assert.equal(heard.calls.at(-1), 1);
    heard.came = { no: "The person said no." };
    for (const [tool, args] of [
      ["ac_application_propose", JOB],
      ["ac_application_state", { proposal: 1 }],
    ] as const)
      assert.match((await callTool(server, tool, args)).refused ?? "", /The person said no/);
  }));

void test("names that would not reach the card whole, and an input off the schema, never reach the app", () =>
  served(async (server, { calls }) => {
    const names = ["Harbor https://harbor.example/a?b=1", "\u200b"];
    for (const company of names) {
      const { refused } = await callTool(server, "ac_application_propose", { ...JOB, company });
      assert.match(refused ?? "", /plain names/);
    }
    for (const args of [{ company: "Harbor Grid" }, { ...JOB, role: "r".repeat(121) }, {}])
      assert.ok("refused" in (await callTool(server, "ac_application_propose", args)));
    for (const proposal of [0, -1, 1.5, "1"])
      assert.ok("refused" in (await callTool(server, "ac_application_state", { proposal })));
    assert.deepEqual(calls, []);
  }));

void test("an error of the app's own reaches the app alone, and the agent hears no detail of it", () =>
  served(async (server, heard) => {
    heard.first = async () => {
      throw new Error("/Users/rana/ApplyCalm/workspace is locked");
    };
    const { refused } = await callTool(server, "ac_application_propose", JOB);
    assert.match(refused ?? "", /could not/);
    assert.doesNotMatch(refused ?? "", /rana|locked/);
    assert.equal(heard.failed.length, 1);
  }));

void test("a stop cuts a call that waits, tells the app its agent left, and frees the port", async () => {
  const waits = Promise.withResolvers<AbortSignal>();
  let port = 0;
  await served(
    async (server) => {
      port = portOf(server);
      const cut = assert.rejects(callTool(server, "ac_application_propose", JOB));
      const signal = await waits.promise;
      await server.stop();
      await cut;
      assert.equal(signal.aborted, true);
      const caller = connectTo(port, "127.0.0.1");
      const [error] = await once(caller, "error");
      assert.equal(error.code, "ECONNREFUSED");
    },
    {
      propose: (_job, signal) => {
        waits.resolve(signal);
        return new Promise(() => {});
      },
    },
  );
});

void test("a port another program holds is said, and nothing listens", async (t) => {
  const other = createServer();
  t.after(() => other.close());
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  const at = other.address();
  assert.ok(typeof at === "object" && at !== null);
  const calls = { propose: noCall, stateOf: noCall, failed: noCall };
  const answer = await serveOutside({ port: at.port, token: Redacted.make(KEY), calls });
  if (answer !== "taken") await answer.stop();
  assert.equal(answer, "taken");
});
