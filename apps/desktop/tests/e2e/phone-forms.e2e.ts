// Which search boxes and code fields take the phone companion's text, and which of its taps, texts
// and keys let a form leave (ARCHITECTURE §8 and §4.4), through the engine's one way in for them
// (remote-press.ts). The phone itself is not built.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

void test("the phone's text fills search boxes and every kind of code field", LIMIT, async () => {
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
    byPhone: { whole: "4821", byInput: "4-8-2-1", byKey: "4-8-2-1", branches: 1 },
    searches: {
      location: { words: ["London, UK"], holds: "London, UK" },
      town: { words: ["المنامة"], holds: "المنامة" },
      city: { words: ["Hill, Testland"], holds: "Hill, Testland" },
      school: { words: ["Orchard Lane College"], holds: "Orchard Lane College" },
    },
    marks: true,
  });
});

const LEFT = { gave: "sent", end: "left" };
const HELD = { gave: "sent", end: "held" };

void test("a form leaves on the phone's tap or Enter, and never on its text", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-sends"),
    forms.pageUrl("person-sends"),
    "phone-sends",
  );
  assert.deepEqual(seen, {
    page: {
      tap: LEFT,
      aside: LEFT,
      enter: LEFT,
      text: HELD,
      tapThenText: HELD,
      // The end of a line in a text sends no form, as Enter would, and a field of one line has none.
      newLine: { ...HELD, gave: "altered" },
      newLineValue: ["ab c", 0],
      whileAgentActs: HELD,
      agentsTab: {
        // Text takes no tab from the agent, so none is typed beside what the agent types.
        text: { gave: "agents-tab", end: "held" },
        holds: "",
        untouched: 0,
        // The first press only takes the tab from the agent.
        first: HELD,
        second: LEFT,
        enter: HELD,
        taken: 2,
      },
    },
    frame: {
      tap: LEFT,
      // A key goes to a frame from another site by a way that counts as no press.
      enter: HELD,
      backspaceThenPageSends: HELD,
      text: HELD,
    },
    // The page of a window never shown hears the tap once it is told of the focus.
    unseen: { gave: { answer: "sent", heard: 1 }, end: "left" },
  });
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
