// Which search boxes and code fields take the phone companion's text, and which of its taps, texts
// and keys let a form leave (ARCHITECTURE §8 and §4.4). The phone is not built. These tests send
// what it would send, and pin what Chromium and the browser engine do with it today.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

void test(
  "the phone's text fills search boxes, and code boxes by one digit at a time",
  LIMIT,
  async () => {
    const seen = await phoneInHost(
      freshFolder("phone-text"),
      forms.pageUrl("code-fields"),
      "phone-text",
    );
    assert.deepEqual(seen, {
      // A box takes one digit, and text that comes at once goes to one box.
      atOnce: { whole: "4821", byInput: "4---", byKey: "4---", branches: 0 },
      // Text presses no key, so a page that waits for one neither moves on nor searches.
      oneByOne: { whole: "4821", byInput: "4-8-2-1", byKey: "4---", branches: 0 },
      // Keys through the debugger do all of it, and count as no press (phone-windows.e2e.ts).
      asKeys: { whole: "4821", byInput: "4-8-2-1", byKey: "4-8-2-1", branches: 1 },
      searches: {
        location: { words: ["London, UK"], holds: "London, UK" },
        town: { words: ["المنامة"], holds: "المنامة" },
        city: { words: ["Hill, Testland"], holds: "Hill, Testland" },
        school: { words: ["Orchard Lane College"], holds: "Orchard Lane College" },
      },
    });
  },
);

void test("a form leaves on the phone's tap or Enter, and never on its text", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-sends"),
    forms.pageUrl("person-sends"),
    "phone-sends",
  );
  assert.deepEqual(seen, {
    page: {
      tap: "left",
      // The first tap only takes the tab from the agent.
      takes: { first: "held", taken: 1, second: "left" },
      text: "held",
      enter: "left",
      debuggerEnter: "held",
    },
    frame: {
      tap: "left",
      // Enter reaches no frame from another site, yet it counts, so the page's own sending leaves.
      enterThenPageSends: "left",
      debuggerEnter: "held",
    },
    // So does a tap that the page of a window never shown does not hear.
    unheard: {
      tapped: { heard: 0, end: "left" },
      untouched: { heard: 0, end: "held" },
    },
  });
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
