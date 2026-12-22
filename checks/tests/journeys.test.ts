import assert from "node:assert/strict";
import { test } from "node:test";
import { findJourneyFaults, screensIn } from "../journeys.ts";

const RENDERER = "apps/desktop/src/renderer";
const SOURCES = [
  {
    path: `${RENDERER}/Root.tsx`,
    text: [
      String.raw`const openedIn = (route: string) => /^workspace\/(\d{1,9})$/.exec(route)?.[1];`,
      "function AppPage({ route }: Props) {",
      '  if (route === "cv" || route.startsWith("cv/")) return <Cvs />;',
      '  return <NewWorkspace route="workspace" />;',
      "}",
    ].join("\n"),
  },
  {
    path: `${RENDERER}/settings/sections.ts`,
    text: 'export const SECTIONS = ["general"] as const;',
  },
  {
    path: `${RENDERER}/profile/ProfilePages.tsx`,
    text: 'if (id === "contact") a();\nconst asked = path[1] === "keep-out";',
  },
  { path: `${RENDERER}/answers/AnswersPages.tsx`, text: 'const asked = more === "remove";' },
  {
    path: `${RENDERER}/setup/SetupScreen.tsx`,
    text: '{step === "welcome" ? a : null}\n{step === "ai" ? b : null}',
  },
];

const both = { file: "a.e2e.ts", title: "in ${language}, it works" };
const JOURNEYS = {
  cv: both,
  "cv/<id>": both,
  workspace: both,
  "workspace/<id>": both,
  "settings/general": both,
  "profile/contact": both,
  "profile/<id>/keep-out": both,
  "answers/<id>/remove": both,
  setup: both,
  "setup/ai": both,
};

const loop = (languages: string, body = "const app = await startApp(folder, { language });") =>
  [
    `for (const language of ${languages}) {`,
    "  void test(`in ${language}, it works`, LIMIT, async () => {",
    `    ${body}`,
    "  });",
    "}",
  ].join("\n");
const testFile = (text: string) => [{ path: "apps/desktop/tests/e2e/a.e2e.ts", text }];
const BOTH = testFile(loop('["en", "ar"] as const'));

const messages = (...args: Parameters<typeof findJourneyFaults>) =>
  findJourneyFaults(...args).map(({ message }) => message);

void test("the screens come from the app's source", () => {
  assert.deepEqual([...screensIn(SOURCES).keys()].toSorted(), Object.keys(JOURNEYS).toSorted());
});

void test("a map with a test in both languages for each screen passes", () => {
  assert.deepEqual(messages(SOURCES, BOTH, JOURNEYS), []);
  const named = testFile(`const LANGUAGES = ["en", "ar"] as const;\n${loop("LANGUAGES")}`);
  assert.deepEqual(messages(SOURCES, named, JOURNEYS), []);
});

void test("a screen with no line, and a line with no screen, are refused", () => {
  const { cv: _cv, ...rest } = JOURNEYS;
  assert.deepEqual(messages(SOURCES, BOTH, { ...rest, gone: both }), [
    'The screen "cv" has no journey.',
    'The app has no screen "gone".',
  ]);
});

void test("a journey in one language only is refused, also when another test has both", () => {
  const english = `${loop('["en"] as const')}\nvoid test("other", () => ["en", "ar"]);`;
  const found = messages(SOURCES, testFile(english), JOURNEYS);
  assert.equal(found.length, Object.keys(JOURNEYS).length);
  assert.equal(found[0], 'The journey of "cv" does not run in "ar": in ${language}, it works');
});

void test("a list the loop narrows first proves no language", () => {
  const onlyEnglish = '.filter((one) => one === "en")';
  const named = `const LANGUAGES = ["en", "ar"] as const;\n${loop(`LANGUAGES${onlyEnglish}`)}`;
  const constant = `const LANGUAGES = ["en", "ar"]${onlyEnglish};\n${loop("LANGUAGES")}`;
  for (const text of [loop(`["en", "ar"]${onlyEnglish}`), named, constant])
    assert.match(
      messages(SOURCES, testFile(text), JOURNEYS)[1] ?? "",
      /does not run in "ar"/,
      text,
    );
});

void test("a language the test's own body names is not one it runs in", () => {
  const english = loop(
    '["en"] as const',
    'const other = messagesOf("ar"); await startApp(folder, { language });',
  );
  const [first] = messages(SOURCES, testFile(english), JOURNEYS);
  assert.equal(first, 'The journey of "cv" does not run in "ar": in ${language}, it works');
});

void test("an address a screen reads for itself needs a journey, and an unknown reader is refused", () => {
  const cvs = { path: `${RENDERER}/cvs/CvsScreen.tsx`, text: 'const a = path[1] === "remove";' };
  assert.deepEqual(messages([...SOURCES, cvs], BOTH, JOURNEYS), [
    'The screen "cv/<id>/remove" has no journey.',
  ]);
  const text = 'const id = route.split("/")[1];';
  assert.deepEqual(messages([...SOURCES, { ...cvs, text }], BOTH, JOURNEYS), []);
  assert.deepEqual(messages([...SOURCES, { path: `${RENDERER}/New.tsx`, text }], BOTH, JOURNEYS), [
    "It reads the parts of an address, and the check does not read it.",
  ]);
});

void test("a title no test has, and a test of a preview page, are refused", () => {
  const journeys = { ...JOURNEYS, cv: { file: "a.e2e.ts", title: "gone" } };
  assert.deepEqual(messages(SOURCES, BOTH, journeys), [
    'The journey of "cv" is not in a.e2e.ts: gone',
  ]);
  const preview = testFile(
    loop('["en", "ar"] as const', 'await startApp(a, { language }); await openScreen(page, "cv");'),
  );
  assert.match(messages(SOURCES, preview, JOURNEYS)[0] ?? "", /opens a preview page/);
});

void test("a source file the check finds no screen in is refused", () => {
  const moved = SOURCES.map((file) =>
    file.path.endsWith("sections.ts") ? { ...file, text: "" } : file,
  );
  assert.ok(messages(moved, BOTH, JOURNEYS).includes("The check finds no screen in it."));
});

void test("only a loop whose language starts the app counts", () => {
  const inside = (body: string) =>
    messages(SOURCES, testFile(loop('["en"] as const', body)), JOURNEYS)[0];
  const missing = 'The journey of "cv" does not run in "ar": in ${language}, it works';
  const start = "const app = await startApp(folder, { language });";
  const compares = 'for (const other of ["en", "ar"]) assert.ok(messagesOf(other));';
  assert.equal(inside(`${start} ${compares}`), missing);
  const fixed = loop(
    '["en", "ar"] as const',
    'await startApp(`a-${language}`, { language: "en" });',
  );
  assert.match(messages(SOURCES, testFile(fixed), JOURNEYS)[0] ?? "", /does not run in "en"/);
  const beside = `${loop('["en"] as const')}\n${loop('["en", "ar"]').replace("in ${", "of ${")}`;
  assert.equal(messages(SOURCES, testFile(beside), JOURNEYS)[0], missing);
});

const plain = (text: string) =>
  messages(
    SOURCES,
    testFile(text),
    Object.fromEntries(Object.keys(JOURNEYS).map((key) => [key, { ...both, title: "it works" }])),
  );

void test("a loop inside the test, one of pairs, and one over other loops count", () => {
  const start = 'await appWith("a", language, turns);';
  const within = `void test("it works", async () => {\n  for (const language of ["en", "ar"]) ${start}\n});`;
  assert.deepEqual(plain(within), []);
  const pairs = `for (const [language, file] of [["en", "a"], ["ar", "b"]] as const)\n  for (const open of [true, false])\n    void test("it works", async () => { ${start} });`;
  assert.deepEqual(plain(pairs), []);
});
