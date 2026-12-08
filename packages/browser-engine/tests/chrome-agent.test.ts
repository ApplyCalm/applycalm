import assert from "node:assert/strict";
import { test } from "node:test";
import { chromeUserAgent, clientHints, hintsFor, presentAsChrome } from "../src/chrome-agent.ts";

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

/** An app that says `native`, and what its own session was told to say, in order. */
const appSaying = (native: string) => {
  const pinned: string[] = [];
  const own = { setUserAgent: (agent: string) => void pinned.push(agent) };
  return { app: { userAgentFallback: native }, own, pinned };
};

void test("the app says Chrome from then on, and its own session keeps Electron's, pinned once", () => {
  const { app, own, pinned } = appSaying(ELECTRON);
  presentAsChrome(app, own, "146.0.7680.216");
  assert.equal(app.userAgentFallback, CHROME);
  assert.deepEqual(pinned, [ELECTRON]);
  // A second tab finds Chrome's already there, and must not pin the app's own session to it.
  presentAsChrome(app, own, "146.0.7680.216");
  assert.equal(app.userAgentFallback, CHROME);
  assert.deepEqual(pinned, [ELECTRON]);
});

void test("a user agent or a version it cannot turn into Chrome's fails, and changes nothing", () => {
  const moved = ELECTRON.replace("Safari/537.36", "Safari/605.1");
  for (const [native, version] of [
    [moved, "146.0.7680.216"],
    ["node", "146.0.7680.216"],
    [ELECTRON, ""],
    [ELECTRON, "unknown"],
  ] as const) {
    const { app, own, pinned } = appSaying(native);
    assert.throws(() => presentAsChrome(app, own, version), /user agent/, `${native} ${version}`);
    assert.equal(app.userAgentFallback, native);
    assert.deepEqual(pinned, []);
  }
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
  // Chromium counts a name with its last dot as the same computer.
  for (const dotted of ["http://localhost./a", "http://forms.localhost.:8080/a"])
    assert.deepEqual(load(dotted, "mainFrame"), HINTS, dotted);
});

void test("no other request gets them: one that has them, a part of a page, a plain http address", () => {
  const has = { "Sec-CH-UA": '"Chromium";v="146"' };
  assert.equal(load("https://jobs.example.com/a", "mainFrame", has), undefined);
  for (const part of ["script", "xhr", "image", "other"])
    assert.equal(load("https://jobs.example.com/a.js", part), undefined, part);
  assert.equal(load("http://jobs.example.com/a", "mainFrame"), undefined);
  assert.equal(load("not an address", "mainFrame"), undefined);
});
