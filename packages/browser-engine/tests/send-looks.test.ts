// Whether a press in doubt may have sent an application, so that its line asks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pressesIn } from "../src/press-said.ts";
import { mayHaveSent } from "../src/send-looks.ts";

const MAIN = { frame: 1, address: "http://127.0.0.1:8080/jobs/12" };
// The page writes this frame itself, so no script of the app runs in it.
const WRITTEN = 7;
const addresses = new Map([
  [MAIN.frame, MAIN.address],
  [WRITTEN, "about:srcdoc"],
]);
const said = (pressed: string) => ({
  text: "Application",
  fields: ["name", "email"],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
  pressed,
});

for (const [name, pressed, told, asks] of [
  ["whose frame told nothing asks by what the app read", "Submit application", 1, true],
  ["on a button that sends nothing does not ask", "Add a note", 1, false],
  ["that only the app read is in no doubt", "Submit application", 0, false],
] as const)
  void test(`a press ${name}`, async () => {
    const presses = pressesIn();
    const [, press] = [presses.lands(1_200), presses.lands(1_300)];
    for (let nth = 0; nth < told; nth += 1)
      presses.told({ ...MAIN, at: 1_000, said: said("Add a note") });
    const read = Promise.resolve(
      new Map([
        [MAIN.frame, said("")],
        [WRITTEN, said(pressed)],
      ]),
    );
    assert.equal(await mayHaveSent({ press, addresses, said: read }), asks);
  });
