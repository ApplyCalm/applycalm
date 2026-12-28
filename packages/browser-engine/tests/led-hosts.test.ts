// Which sites a page of another site led to, by the links read on it. Made-up sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ledFrom } from "../src/led-hosts.ts";

const links = (...addresses: string[]) =>
  new Map(addresses.map((address, index) => [`e${String(index)}`, address]));

void test("a page leads to the sites its links name, and never to its own", () => {
  const page = links(
    "https://kestrel.example/jobs",
    "https://forms.example/kestrel/7",
    "https://FORMS.example/kestrel/8",
    "mailto:jobs@kestrel.example",
  );
  assert.deepEqual(ledFrom(page, "https://kestrel.example/careers"), ["forms.example"]);
});

void test("a site with and without www is one site, which names itself", () => {
  const page = links("https://www.kestrel.example/jobs", "https://jobs.kestrel.example/7");
  assert.deepEqual(ledFrom(page, "https://kestrel.example"), ["jobs.kestrel.example"]);
  assert.deepEqual(ledFrom(links("https://kestrel.example/7"), "https://www.kestrel.example"), []);
  assert.deepEqual(ledFrom(links("https://kestrel.example./7"), "https://kestrel.example"), []);
});
