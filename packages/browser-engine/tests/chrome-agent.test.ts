import assert from "node:assert/strict";
import { test } from "node:test";
import { chromeUserAgent, clientHints, hintsFor } from "../src/chrome-agent.ts";

const ELECTRON =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ApplyCalm/0.0.1 Chrome/146.0.7680.216 Electron/45.4.1 Safari/537.36";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36";

void test("Electron's user agent becomes Chrome's, with no word of the app or of Electron", () => {
  assert.equal(chromeUserAgent(ELECTRON, "146.0.7680.216"), CHROME);
  assert.equal(chromeUserAgent(CHROME, "146.0.7680.216"), CHROME);
});

void test("a user agent of another form stays as it is", () => {
  assert.equal(chromeUserAgent("node", "146.0.7680.216"), "node");
});

void test("the hints name Chromium, its major version and the system, as Chromium orders them", () => {
  assert.deepEqual(clientHints("146.0.7680.216", "darwin"), {
    "sec-ch-ua": '"Not-A.Brand";v="24", "Chromium";v="146"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"macOS"',
  });
  assert.deepEqual(clientHints("147.0.1.2", "win32"), {
    "sec-ch-ua": '"Chromium";v="147", "Not.A/Brand";v="8"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
  });
  assert.equal(clientHints("148.0.0.0", "linux")["sec-ch-ua-platform"], '"Linux"');
  assert.equal(
    clientHints("148.0.0.0", "linux")["sec-ch-ua"],
    '"Not/A)Brand";v="99", "Chromium";v="148"',
  );
});

const HINTS = clientHints("146.0.7680.216", "darwin");
const load = (url: string, resourceType: string, requestHeaders: Record<string, string> = {}) =>
  hintsFor({ url, resourceType, requestHeaders }, HINTS);

void test("a page or a frame loaded from a secure address gets the hints", () => {
  assert.deepEqual(load("https://jobs.example.com/orchard-lane/1", "mainFrame"), HINTS);
  assert.deepEqual(load("https://boards.example.com/embed", "subFrame"), HINTS);
  for (const local of ["http://127.0.0.1:8080/a", "http://localhost:8080/a", "http://[::1]/a"])
    assert.deepEqual(load(local, "mainFrame"), HINTS, local);
  assert.deepEqual(load("http://forms.localhost/a", "subFrame"), HINTS);
});

void test("no other request gets them: one that has them, a part of a page, a plain http address", () => {
  const has = { "Sec-CH-UA": '"Chromium";v="146"' };
  assert.equal(load("https://jobs.example.com/a", "mainFrame", has), undefined);
  for (const part of ["script", "xhr", "image", "other"])
    assert.equal(load("https://jobs.example.com/a.js", part), undefined, part);
  assert.equal(load("http://jobs.example.com/a", "mainFrame"), undefined);
  assert.equal(load("not an address", "mainFrame"), undefined);
});
