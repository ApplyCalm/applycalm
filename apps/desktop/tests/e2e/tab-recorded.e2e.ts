// What a recording of the application's tab keeps (T3_FEATURES §7), in tabs of tab-host.ts: what
// the agent did, and never a page with a password or a detail only the person fills, nor anything
// from the moment the person uses the tab or has it. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { recordedInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const readSeen = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown));
// The run, started once for the tests below.
let ran: Promise<unknown> | undefined;
const seen = async (name: string) =>
  readSeen(await (ran ??= recordedInHost(freshFolder("tab-recorded"), forms.pageUrl("recorded"))))[
    name
  ];

const goesOn = (...kept: string[]) => ({ kept, left: false, failures: [] });
const stopped = (...kept: string[]) => ({ kept, left: true, failures: [] });

void test("a recording keeps the page the agent read and what it typed", LIMIT, async () => {
  assert.deepEqual(await seen("filled"), goesOn("blue", "green"));
});

void test("nothing of a page is kept from a step on that asks for a password", LIMIT, async () => {
  assert.deepEqual(await seen("password"), goesOn("blue"));
});

void test(
  "a step with the person's date of birth is not kept, also when the agent never read it",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("unread"), goesOn("blue"));
  },
);

void test(
  "a step with the person's date of birth that the site shows for a moment is not kept",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("passedBy"), goesOn("blue"));
  },
);

void test(
  "a date of birth that the site shows only while a picture is made is not kept",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("flashed"), goesOn("blue"));
    assert.deepEqual(await seen("flashedDeaf"), goesOn("blue"));
  },
);

void test("a date of birth that is off the page only for the read is not kept", LIMIT, async () => {
  assert.deepEqual(await seen("offForTheRead"), goesOn("blue"));
});

void test("a picture that still shows the page before is not kept", LIMIT, async () => {
  assert.deepEqual(await seen("heldLook"), goesOn("blue"));
});

void test(
  "an agent's step finds the field it read, also while a picture waits",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("relabelled"), { holds: "Mira Haddad", failures: [] });
  },
);

void test("a frame that stops answering holds up no step of the agent's", LIMIT, async () => {
  assert.deepEqual(await seen("stuck"), { said: "typed", ...goesOn() });
});

void test("nothing is kept once the person pressed Send it", LIMIT, async () => {
  assert.deepEqual(await seen("sent"), stopped("blue"));
});

void test(
  "a field found the person's before the recording began keeps its page out under another name",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("renamed"), goesOn());
  },
);

void test("the page after one with a password is kept again", LIMIT, async () => {
  assert.deepEqual(await seen("nextPage"), goesOn("blue", "green"));
});

void test("a recording ends as the person uses the tab", LIMIT, async () => {
  assert.deepEqual(await seen("pressed"), { theirs: false, left: true, failures: [] });
});

void test("a page the person used before the turn is not kept", LIMIT, async () => {
  assert.deepEqual(await seen("usedBefore"), goesOn());
});

void test(
  "a form in a frame from another site is kept but for what is the person's",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("framed"), goesOn("blue", "green", "white"));
  },
);

void test(
  "a recording ends with the agent's hold of the tab, its turn and the setting, and what it had not looked at goes",
  LIMIT,
  async () => {
    assert.deepEqual(await seen("handedOver"), stopped("blue"));
    assert.deepEqual(await seen("turnedOff"), stopped("blue"));
    assert.deepEqual(await seen("offAndOn"), stopped("blue"));
    assert.deepEqual(await seen("ended"), stopped("blue"));
  },
);

void test("no window came to the front", LIMIT, neverInFront);
