// What a problem report may say of an error: nothing the error itself was told (PRIVACY.md).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { errorFact } from "../../src/main/error-facts.ts";

const AT = new Date("2026-12-04T11:14:03.120Z");
// Made-up data only (AGENTS.md, rule 8).
const HOME = "/Users/mona.haddad";
const APP = join(HOME, "Applications/ApplyCalm.app/Contents/Resources/app.asar");
const PRIVATE = [
  "Mona Haddad",
  "mona@example.com",
  "sk-made-up-key-0123456789",
  "https://jobs.example/kestrel/42",
  "Kestrel Maps",
  `${HOME}/Documents/cv.pdf`,
  "C:\\Users\\mona\\cv.pdf",
];
const TOLD = PRIVATE.join(" ");
/** The place a frame of our own bundle has, in the app's folder. */
const at = (file: string, place = "12:345") => `${pathToFileURL(join(APP, file)).href}:${place}`;
const factOf = (error: unknown) => errorFact(error, { kind: "jobAction", at: AT, app: APP });

/** `error` with the stack V8 gives it, its frames in the app's own files. */
function thrown<E extends Error>(error: E, frames: readonly string[]): E {
  const head = `${error.constructor.name}: ${error.message}`;
  error.stack = [head, ...frames.map((frame) => `    at ${frame}`)].join("\n");
  return error;
}

function holdsNothing(error: unknown): void {
  const said = JSON.stringify(factOf(error));
  for (const words of [...PRIVATE, "mona", "Mona", "Haddad", "Kestrel", "cv.pdf"])
    assert.ok(!said.includes(words), `${words} in ${said}`);
}

void test("an error is its time, our kind, its class, its code and our own places", () => {
  const error = thrown(Object.assign(new TypeError(TOLD), { code: "ENOENT" }), [
    `Q.run (${at("main.js")})`,
    at("chunks/profile-1a2b3c.js", "3:9"),
    `async ${at("main.js", "1:2")}`,
  ]);
  assert.deepEqual(factOf(error), {
    at: AT.toISOString(),
    kind: "jobAction",
    name: "TypeError",
    code: "ENOENT",
    places: ["main.js:12:345", "chunks/profile-1a2b3c.js:3:9", "main.js:1:2"],
  });
  holdsNothing(error);
});

void test("nothing of a message, a cause, a group or a name set on an error gets in", () => {
  const frames = [`run (${at("main.js")})`];
  const inner = thrown(new Error(TOLD), frames);
  holdsNothing(inner);
  holdsNothing(thrown(new Error("outer", { cause: new Error(TOLD, { cause: TOLD }) }), frames));
  holdsNothing(thrown(new AggregateError([inner, TOLD, { told: TOLD }], TOLD), frames));
  for (const name of [...PRIVATE, "Mona", "MonaHaddad", "constructor"]) {
    const named = thrown(Object.assign(new Error("x"), { name, code: name }), frames);
    holdsNothing(named);
    assert.equal(factOf(named).name, "Error");
    assert.equal(factOf(named).code, undefined);
  }
  assert.equal(factOf(Object.assign(new Error("x"), { name: "AbortError" })).name, "AbortError");
});

void test("a code comes from the cause when the error has none of its own", () => {
  const cause = Object.assign(new Error(TOLD), { code: "EEXIST" });
  assert.equal(factOf(new Error("x", { cause })).code, "EEXIST");
  const ring = new Error("x");
  ring.cause = ring;
  assert.equal(factOf(ring).code, undefined);
  assert.equal(
    factOf(Object.assign(new Error("x"), { code: "ERR_INVALID_ARG_TYPE" })).code,
    "ERR_INVALID_ARG_TYPE",
  );
});

void test("a frame outside the app's own files adds no place", () => {
  const error = thrown(new Error("x"), [
    `open (file://${HOME}/Documents/mona.js:1:2)`,
    `open (${HOME}/Documents/main.js:1:2)`,
    `read (${at("node_modules/made-up/index.js")})`,
    "readFileSync (node:fs:12:3)",
    `eval (eval at run (${at("main.js")}), <anonymous>:1:2)`,
    `run (${at("main.js", "7:8")})`,
  ]);
  assert.deepEqual(factOf(error).places, ["main.js:7:8"]);
  holdsNothing(error);
});

void test("a message with lines shaped as frames adds no place", () => {
  const frame = `    at Mona (${at("main.js", "5550123:1")})`;
  const error = thrown(new Error(`Mona\n${frame}\n${frame}`), [`run (${at("main.js", "7:8")})`]);
  assert.deepEqual(factOf(error).places, ["main.js:7:8"]);
  // A message changed after the throw can't be told from the frames under it.
  error.message = "another";
  assert.deepEqual(factOf(error).places, []);
  holdsNothing(error);
});

void test("at most eight places are kept, the nearest to the throw first", () => {
  const frames = Array.from({ length: 20 }, (_, line) => `run (${at("main.js", `${line}:1`)})`);
  const { places } = factOf(thrown(new Error("x"), frames));
  assert.equal(places.length, 8);
  assert.equal(places[0], "main.js:0:1");
});

void test("what is no error says only what sort of value it was", () => {
  for (const [value, name] of [
    [TOLD, "string"],
    [{ message: TOLD, name: TOLD, stack: TOLD }, "object"],
    [undefined, "undefined"],
  ] as const) {
    assert.deepEqual(factOf(value), { at: AT.toISOString(), kind: "jobAction", name, places: [] });
    holdsNothing(value);
  }
});

void test("an error that throws as it is read is still a fact", () => {
  const error = new Error("x");
  Object.defineProperty(error, "stack", {
    get: () => {
      throw new Error(TOLD);
    },
  });
  assert.deepEqual(factOf(error), {
    at: AT.toISOString(),
    kind: "jobAction",
    name: "Error",
    places: [],
  });
});
