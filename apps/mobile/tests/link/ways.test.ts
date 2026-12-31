import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted } from "effect";
import {
  ALL_NEAR_MS,
  ANSWER_MS,
  type Computer,
  NEAR_MS,
  QUIET_MS,
  SERVER_MS,
  SERVER_QUIET_MS,
  TAILSCALE_MS,
  urlOf,
  waysTo,
} from "../../src/link/ways.ts";

const [HOME, OFFICE, TAILSCALE] = ["192.168.1.20", "10.0.0.4", "100.64.0.9"];
const KEYS = [Redacted.make("n".repeat(43)), Redacted.make("o".repeat(43))];
const computer: Computer = { hosts: [HOME], port: 24_000, key: new Uint8Array(32) };
const meets = () => assert.fail("Nothing is opened here");

const tried = (given: Partial<Computer>, served = true) =>
  waysTo({ ...computer, ...given }, served ? meets : undefined).map(
    ({ host = "server", answerMs, quietMs }) => [host, answerMs, quietMs],
  );

void test("an IPv6 address stands in brackets before its port", () => {
  assert.equal(urlOf(HOME, 24_000), "ws://192.168.1.20:24000");
  const { hostname, port } = new URL(urlOf("fd7a:115c:a1e0::7", 24_000));
  assert.deepEqual([hostname, port], ["[fd7a:115c:a1e0::7]", "24000"]);
});

void test("without the server each private address has the same time, and no other is called", () => {
  const hosts = [HOME, "203.0.113.7", TAILSCALE, "::1"];
  const both = [HOME, TAILSCALE].map((host) => [host, ANSWER_MS, QUIET_MS]);
  assert.deepEqual(tried({ hosts }), both);
  // A build that knows no server has no use for the keys.
  assert.deepEqual(tried({ hosts, meet: KEYS }, false), both);
});

void test("the server comes last, once for each key, and the addresses have less time then", () => {
  assert.deepEqual(tried({ hosts: [HOME, TAILSCALE], meet: KEYS }), [
    [HOME, NEAR_MS, QUIET_MS],
    [TAILSCALE, TAILSCALE_MS, QUIET_MS],
    ["server", SERVER_MS, SERVER_QUIET_MS],
    ["server", SERVER_MS, SERVER_QUIET_MS],
  ]);
});

void test("many addresses share their time, and those that had less come after the server", () => {
  const [meet, server] = [KEYS.slice(0, 1), ["server", SERVER_MS, SERVER_QUIET_MS]];
  const hosts = Array.from({ length: 6 }, (_, at) => `10.0.0.${at + 1}`);
  const all = tried({ hosts, meet });
  assert.deepEqual(all[ALL_NEAR_MS / NEAR_MS], server);
  assert.deepEqual(all.slice(5), [
    ["10.0.0.5", ANSWER_MS, QUIET_MS],
    ["10.0.0.6", ANSWER_MS, QUIET_MS],
  ]);
  assert.deepEqual(tried({ hosts: [HOME, OFFICE, "10.0.0.5", TAILSCALE], meet }).slice(3), [
    [TAILSCALE, 2000, QUIET_MS],
    server,
    [TAILSCALE, ANSWER_MS, QUIET_MS],
  ]);
});

void test("a phone that had the computer at the server looks at home and over Tailscale once before", () => {
  const meet = KEYS.slice(0, 1);
  const server = ["server", SERVER_MS, SERVER_QUIET_MS];
  const all = { hosts: [TAILSCALE, OFFICE, HOME], meet, wasThere: true };
  assert.deepEqual(tried(all), [
    [OFFICE, NEAR_MS, QUIET_MS],
    [TAILSCALE, NEAR_MS, QUIET_MS],
    server,
    [TAILSCALE, ANSWER_MS, QUIET_MS],
    [HOME, ANSWER_MS, QUIET_MS],
  ]);
  assert.deepEqual(tried({ ...all, home: HOME })[0], [HOME, NEAR_MS, QUIET_MS]);
  assert.deepEqual(tried({ ...all, hosts: [HOME] }), [[HOME, NEAR_MS, QUIET_MS], server]);
  // The keys went as the person turned the server off, and every address counts again.
  assert.equal(tried({ hosts: [TAILSCALE, HOME], home: HOME, wasThere: true }).length, 2);
});

void test("the address where the phone last reached the computer comes after the server", () => {
  const meet = KEYS.slice(0, 1);
  const last = [HOME, ANSWER_MS, QUIET_MS];
  const away = { hosts: [OFFICE, TAILSCALE], meet, home: HOME };
  assert.deepEqual(tried(away).at(-1), last);
  assert.deepEqual(tried({ ...away, wasThere: true }), [
    [OFFICE, NEAR_MS, QUIET_MS],
    [TAILSCALE, NEAR_MS, QUIET_MS],
    ["server", SERVER_MS, SERVER_QUIET_MS],
    last,
    [TAILSCALE, ANSWER_MS, QUIET_MS],
  ]);
  assert.deepEqual(tried(away, false).at(-1), last);
  assert.equal(tried({ ...away, hosts: [HOME, OFFICE] }).length, 3, "Not twice");
  assert.equal(tried({ ...away, home: "203.0.113.7" }).length, 3, "No address of the internet");
});

void test("the socket at the server is opened with the key of its way", () => {
  const asked: string[] = [];
  const ways = waysTo({ ...computer, hosts: [], meet: KEYS }, (key) => {
    asked.push(Redacted.value(key));
    return assert.fail("Not opened");
  });
  for (const { open } of ways) assert.throws(open);
  assert.deepEqual(asked, KEYS.map(Redacted.value));
});
