// A page's own message on the person's phone (ARCHITECTURE §8): it comes to the phone and to the
// computer, the first answer wins, and an OK from the phone lets a form leave by the same rule as
// one at the computer (§4.4). Every window here stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const CLEAR = ["confirm", "Clear the form?", "127.0.0.1"];
const HELP = ["alert", "Write to jobs@orchard.example.", "127.0.0.1"];
const FIRST = { other: false, first: true, again: false, tap: "sent", gone: true };

void test(
  "the first answer to a page's message wins, from the phone or the computer",
  LIMIT,
  async () => {
    const seen = await phoneInHost(
      freshFolder("phone-boxes"),
      forms.pageUrl("boxes"),
      "phone-boxes",
    );
    assert.deepEqual(seen, {
      agents: { heard: [], answer: false },
      answers: {
        ok: { ...FIRST, said: "OK" },
        cancel: { ...FIRST, said: "Cancel" },
        alert: { ...FIRST, said: "Cancel" },
        computerFirst: { late: false, said: "OK" },
        heard: [CLEAR, null, CLEAR, null, HELP, null, CLEAR, null],
      },
      twoAtOnce: {
        answered: [true, true, true],
        inFrame: ["confirm", "In the frame?", "localhost"],
        left: CLEAR,
        // Electron takes back every box of a page or none.
        stays: [false, false],
        gone: [true, true],
        said: "OK",
      },
      nameless: ["alert", "Read this", "no site"],
      leaves: { gave: "sent", end: "left" },
      handedBack: { gave: "sent", end: "held" },
    });
  },
);

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
