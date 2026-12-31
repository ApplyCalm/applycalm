import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Redacted } from "effect";
import { addressOf, askServer, type ServerAt } from "../src/client.ts";
import { KeyRefused } from "../src/refusals.ts";
import { StandInServer } from "./stand-in.ts";

const COMPUTER = Redacted.make("c".repeat(43));
const STATE = {
  system: "ios",
  sandbox: true,
  notices: "ab".repeat(32),
  lockScreen: null,
  computers: [COMPUTER],
} as const;
const NOTICE = { title: "Northwind Books", body: "Backend Engineer", replaces: "ready-12" };

const at = (server: StandInServer) => ({
  address: "https://server.example",
  version: "0.0.1",
  fetch: server.fetch,
});

void test("a phone registers without a key, and then its computer reaches it with its own", async () => {
  const server = new StandInServer();
  const { id, key } = await Effect.runPromise(
    askServer(at(server), undefined, ({ registering }) => registering.register()),
  );
  await Effect.runPromise(
    askServer(at(server), key, ({ phone }) => phone.setPhone({ payload: { change: 1, ...STATE } })),
  );
  const call = { params: { phone: id }, payload: NOTICE };
  await Effect.runPromise(
    askServer(at(server), COMPUTER, ({ sending }) => sending.sendNotice(call)),
  );
  assert.deepEqual(server.notices, [{ phone: id, ...NOTICE }]);
  const stranger = Redacted.make("s".repeat(43));
  const refused = askServer(at(server), stranger, ({ sending }) => sending.sendNotice(call));
  assert.ok((await Effect.runPromise(Effect.flip(refused))) instanceof KeyRefused);
  // The computer's key reaches the phone and changes nothing of it.
  const deleted = askServer(at(server), COMPUTER, ({ phone }) => phone.forget());
  assert.ok((await Effect.runPromise(Effect.flip(deleted))) instanceof KeyRefused);
  assert.equal(server.phones.size, 1);
});

void test("a call says the app's version, carries no cookie and follows no other address", async () => {
  const seen: [string, RequestInit | undefined][] = [];
  const fetch: ServerAt["fetch"] = async (input, init) => {
    seen.push([new Request(input).url, init]);
    return new Response(null, { status: 204 });
  };
  const server = { address: "https://server.example", version: "0.0.7", fetch };
  await Effect.runPromise(askServer(server, COMPUTER, ({ phone }) => phone.forget()));
  const [[address, init] = []] = seen;
  assert.equal(address, "https://server.example/v1/phone");
  assert.deepEqual([init?.credentials, init?.redirect], ["omit", "error"]);
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("applycalm-version"), "0.0.7");
  assert.equal(headers.get("authorization"), `Bearer ${"c".repeat(43)}`);
  // No number of a trace, which the person was not told of.
  assert.deepEqual([...headers.keys()].toSorted(), ["applycalm-version", "authorization"]);
  assert.equal(seen.length, 1);
});

void test("the address of a build is encrypted, or of the person's own network", () => {
  assert.equal(addressOf(undefined), undefined);
  assert.equal(addressOf(""), undefined);
  assert.equal(addressOf("https://server.example/"), "https://server.example");
  for (const own of [
    "http://192.168.1.20:8080",
    "http://127.0.0.1:41",
    "http://172.20.0.5:8080",
    // Tailscale gives its addresses out of 100.64.0.0/10.
    "http://100.101.102.103:8080",
  ])
    assert.equal(addressOf(own), own);
  for (const wrong of [
    "http://172.32.0.5",
    "http://100.128.0.1",
    "http://server.example",
    "http://10.example.com",
    "http://localhost.example.com",
    "ftp://server.example",
    "server.example",
  ])
    assert.throws(() => addressOf(wrong), wrong);
});
