// The closed parts of a form on a real Chromium tab with no playbook: the agent opens one by the
// button that is its heading and fills what it holds. One run of the page serves all the tests.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { closedPartsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const PAGE = forms.pageUrl("closed-parts");
const ACTED = { acted: true };
const PERSONS = { handoff: "button_needs_human" };
const STAYS = { refused: "part_stays_closed" };
const SITE = new URL(PAGE).host;
const FRAME = `${new URL(PAGE).origin.replace("127.0.0.1", "localhost")}/closed-parts-inside#elsewhere`;

const Answers = Schema.Record(Schema.String, Schema.Unknown);
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    sending: Answers,
    opening: Answers,
    unproved: Answers,
    more: Answers,
    stays: Answers,
    elsewhere: Answers,
    touched: Schema.Array(Schema.Unknown),
    stuck: Answers,
    busy: Answers,
    leaves: Schema.Unknown,
  }),
);
const run = closedPartsInHost(freshFolder("closed-parts"), PAGE).then(readSeen);

/** Whether each of `answers` is `answer`, and there are as many as the page was asked for. */
function eachIs(answers: Readonly<Record<string, unknown>>, count: number, answer: unknown): void {
  assert.equal(Object.keys(answers).length, count);
  for (const [name, given] of Object.entries(answers)) assert.deepEqual(given, answer, name);
}

void test(
  "the agent opens a closed part by its heading, and fills what it holds",
  LIMIT,
  async () => {
    const { opening } = await run;
    assert.deepEqual(opening, {
      // No read shows a field of a part before it is open.
      closed: "",
      opened: {
        profile: ACTED,
        name: ACTED,
        jobs: ACTED,
        employer: ACTED,
        arabic: ACTED,
        redrawn: ACTED,
        framed: ACTED,
      },
      pressed: ["Profile Information", "Employment History", "المستندات", "Referred by"],
      held: 0,
    });
  },
);

void test("what a part sends as it opens waits for the person", LIMIT, async () => {
  const { sending } = await run;
  eachIs(sending, 3, { answer: { ...PERSONS, pagePosted: true }, sites: [SITE], stays: true });
  const sent = forms.requests.filter(({ method, path }) => method !== "GET" || path.includes("?"));
  assert.deepEqual(sent, []);
});

void test("a button that is not all its heading holds is the person's", LIMIT, async () => {
  eachIs((await run).unproved, 11, PERSONS);
});

void test(
  "a heading's button that sends, leads on or says more is the person's",
  LIMIT,
  async () => {
    eachIs((await run).more, 8, PERSONS);
  },
);

void test(
  "a heading's button that opens no closed part is not pressed, and the tab stays",
  LIMIT,
  async () => {
    eachIs((await run).stays, 12, STAYS);
  },
);

void test("a part that is covered, renamed or on another site is not opened", LIMIT, async () => {
  assert.deepEqual((await run).elsewhere, {
    References: { failed: "Timeout 5000ms exceeded." },
    // It says "Submit application" by the time a press could reach it.
    "Formal Education": PERSONS,
    "More skills": { handoff: "site_not_confirmed", pageConfirmed: true, frame: FRAME },
  });
});

void test("no button the agent was refused heard a press", LIMIT, async () => {
  assert.deepEqual((await run).touched, []);
});

void test(
  "the agent hears that a press opened nothing, and hears it of no step",
  LIMIT,
  async () => {
    assert.deepEqual((await run).stuck, { part: { refused: "part_not_opened" }, step: ACTED });
  },
);

void test(
  "a page that stands still or leaves holds the agent no longer than the limit",
  LIMIT,
  async () => {
    const { busy, leaves } = await run;
    // The person took the tab meanwhile, or the page gave no answer in time.
    assert.deepEqual(busy, {
      stopped: { answer: ACTED, soon: true },
      late: { answer: ACTED, soon: true },
    });
    assert.deepEqual(leaves, ACTED);
  },
);
