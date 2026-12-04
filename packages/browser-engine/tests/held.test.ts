import assert from "node:assert/strict";
import { test } from "node:test";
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
