import assert from "node:assert/strict";
import { test } from "node:test";
import { sameSite } from "../src/agent-press.ts";
import { neverLeft } from "../src/held.ts";

void test("pre-connection and certificate errors are classified as never leaving this computer", () => {
  for (const error of [
    "net::ERR_NAME_NOT_RESOLVED",
    "net::ERR_NAME_RESOLUTION_FAILED",
    "net::ERR_ADDRESS_UNREACHABLE",
    "net::ERR_CONNECTION_REFUSED",
    "net::ERR_CONNECTION_TIMED_OUT",
    "net::ERR_PROXY_CONNECTION_FAILED",
    "net::ERR_CERT_AUTHORITY_INVALID",
  ]) {
    assert.equal(neverLeft(error), true, error);
  }
});

void test("errors that can occur after bytes leave are not classified as unsent", () => {
  for (const error of [
    "net::ERR_INTERNET_DISCONNECTED",
    "net::ERR_CONNECTION_RESET",
    "net::ERR_EMPTY_RESPONSE",
    "net::ERR_INVALID_HTTP_RESPONSE",
  ]) {
    assert.equal(neverLeft(error), false, error);
  }
});

/** Pairs of addresses, a form's and the one its site moves it to. */
const moves = (...pairs: readonly (readonly [string, string])[]) => pairs;

// Chromium's own move to https keeps the port, or takes 80 to 443 (RFC 6797 §8.3), and a host
// written whole ends with a dot that names the same host, as a site card reads it.
void test("a form Send it let go goes on to the same host and port, or to https as Chromium moves it", () => {
  for (const [from, to] of moves(
    ["https://maple.example/apply", "https://maple.example/thanks"],
    ["https://Maple.Example/apply", "https://maple.example/thanks"],
    ["https://maple.example./apply", "https://maple.example/thanks"],
    ["http://maple.example/apply", "https://maple.example/apply"],
    ["http://maple.example:80/apply", "https://maple.example:443/apply"],
    ["http://maple.example:443/apply", "https://maple.example/apply"],
    ["http://maple.example:8080/apply", "https://maple.example:8080/apply"],
    // A page's socket is on the site of the page.
    ["https://maple.example/apply", "wss://maple.example/live"],
    ["ws://maple.example/live", "http://maple.example/apply"],
  )) {
    assert.equal(sameSite(from, to), true, `${from} to ${to}`);
  }
});

void test("a form Send it let go goes to no other host, no other port, back to http, or a page with no host", () => {
  for (const [from, to] of moves(
    ["https://maple.example/apply", "http://maple.example/apply"],
    ["https://maple.example/apply", "https://jobs.maple.example/apply"],
    ["https://maple.example/apply", "https://maple.example:8443/apply"],
    ["https://maple.example/apply", "wss://jobs.maple.example/live"],
    ["wss://maple.example/live", "http://maple.example/apply"],
    ["http://maple.example:8080/apply", "https://maple.example/apply"],
    ["https://maple.example/apply", "https://maple.example@orchard.example/apply"],
    ["blob:https://maple.example/one", "blob:https://maple.example/two"],
    ["data:text/html,one", "data:text/html,two"],
    ["file:///forms/one", "file:///forms/two"],
    ["about:blank", "about:srcdoc"],
  )) {
    assert.equal(sameSite(from, to), false, `${from} to ${to}`);
  }
});
