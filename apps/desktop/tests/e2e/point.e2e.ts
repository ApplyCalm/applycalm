// A person points at the fields of a form in a hidden tab, by mouse and by keys: a plain field, a
// drawn list, a choice, a field only they fill, one in a frame of another site, and the button that
// would send the form. The page hears nothing of it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { pointInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const Field = Schema.Struct({
  question: Schema.String,
  kind: Schema.String,
  group: Schema.optionalKey(Schema.String),
  nth: Schema.Int,
  of: Schema.Int,
  page: Schema.String,
});
const Heard = Schema.Struct({ heard: Schema.Array(Schema.String), focus: Schema.String });
const Places = Schema.Struct({ page: Heard, frame: Heard });
const Read = Schema.Struct({
  read: Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String }),
});
const readResult = Schema.decodeUnknownSync(
  Schema.Struct({
    seen: Schema.Record(Schema.String, Field),
    send: Field,
    pressed: Schema.Struct({ taken: Schema.Boolean, counts: Schema.Boolean }),
    nothing: Schema.optionalKey(Field),
    keys: Schema.Array(Field),
    kept: Field,
    heard: Places,
    found: Schema.Struct({ value: Schema.String }),
    drawn: Schema.Struct({ pointing: Schema.Int, stopped: Schema.Int }),
    after: Schema.Struct({ ...Places.fields, counts: Schema.Boolean }),
    first: Read,
    again: Read,
  }),
);

void test(
  "pointing names each field by its question, and the page hears none of it",
  LIMIT,
  async () => {
    const address = forms.pageUrl("point-at");
    const result = readResult(await pointInHost(freshFolder("point"), address));
    const alone = { nth: 1, of: 1, page: address };
    const [city, country] = [
      { question: "City you live in", kind: "textbox", ...alone },
      { question: "Country", kind: "combobox", ...alone },
    ];
    const work = "May you work in Portugal?";
    const send = { question: "Submit application", kind: "button", ...alone };
    assert.deepEqual(result.seen, {
      city,
      arrow: country,
      legend: { question: work, kind: "group", ...alone },
      // An answer means its question, and never says which one is given.
      yes: { question: work, kind: "group", ...alone },
      birth: { question: "Date of birth", kind: "textbox", ...alone },
      start: { question: "When can you start?", kind: "textbox", ...alone },
      send,
    });
    assert.deepEqual(result.send, send, "a press picks the button it is over");
    assert.equal(result.nothing, undefined, "nothing is named beside the form");
    assert.deepEqual(result.keys, [city, country, city, send], "the keys go round the fields");

    const untouched = { heard: [], focus: "BODY" };
    assert.deepEqual(result.heard, { page: untouched, frame: untouched });
    const posted = forms.requests.filter(({ method }) => method === "POST");
    assert.deepEqual(posted, [], "the press sent no form");
    const none = { taken: false, counts: false };
    assert.deepEqual(result.pressed, none, "a pick takes no tab and lets no form leave");

    assert.ok(result.drawn.pointing > 100, "the field pointed at is outlined");
    assert.equal(result.drawn.stopped, 0, "the outline goes with the pointing");
    assert.ok(result.after.page.heard.includes("click"), "the page has the mouse again");
    assert.ok(result.after.counts, "and a press counts again");

    assert.deepEqual(result.again, result.first, "the agent's refs name what they named");
    const { tree } = result.again.read;
    assert.ok(tree.includes(`button "Submit application" [ref=${result.found.value}]`));
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
