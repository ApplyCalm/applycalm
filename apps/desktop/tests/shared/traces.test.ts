// The address of the person's collector, as Settings takes it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { choicesOf } from "../../src/shared/choices.ts";
import { isSettings } from "../../src/shared/settings.ts";
import { traceAddress } from "../../src/shared/traces.ts";

void test("a collector's address is a whole web address with no name or password", () => {
  assert.equal(
    traceAddress(" http://localhost:4318/v1/traces "),
    "http://localhost:4318/v1/traces",
  );
  assert.equal(
    traceAddress("https://traces.example/v1/traces"),
    "https://traces.example/v1/traces",
  );
  for (const refused of [
    "localhost:4318",
    "traces.example",
    "ftp://traces.example/v1",
    "file:///tmp/traces",
    "https://ada:secret@traces.example/v1/traces",
    "https://ada@traces.example",
    "http://",
    "http:traces.example/v1/traces",
    "https:/traces.example/v1/traces",
    "https:///traces.example/v1/traces",
    String.raw`https:\\traces.example\v1`,
    "two words",
    `https://traces.example/${"a".repeat(2048)}`,
  ])
    assert.equal(traceAddress(refused), undefined, refused);
});

void test("there is no address until the person saves one, and settings hold no broken one", () => {
  const settings = { language: "en", appearance: "system" } as const;
  assert.equal(choicesOf(settings).traceAddress, "");
  assert.equal(isSettings({ ...settings, traceAddress: "" }), true);
  assert.equal(isSettings({ ...settings, traceAddress: "http://localhost:4318/v1/traces" }), true);
  assert.equal(
    isSettings({ ...settings, traceAddress: "https://ada:secret@traces.example" }),
    false,
  );
});
