// AGENTS.md rule 25 and ENGINEERING §2.3: every screen has a journey that runs in English and in
// Arabic. The screens come from the app's own source, and apps/desktop/tests/e2e/journeys.ts names
// the test of each.
import type { Journey } from "../apps/desktop/tests/e2e/journeys.ts";
import { blankComments, matchingToken, partsOf, tokenize, type Token } from "./lexer.ts";
import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

const RENDERER = "apps/desktop/src/renderer/";
const E2E = "apps/desktop/tests/e2e/";
const MAP = `${E2E}journeys.ts`;

const found = (code: string, pattern: RegExp): string[] =>
  [...code.matchAll(pattern)].map((match) => match[1] ?? "");

/** The addresses Root.tsx compares a route with: a page, a page with an id, and the first page. */
function pagesIn(code: string): string[] {
  const page = code.slice(code.indexOf("function AppPage("));
  return [
    ...found(page, /route === "([^"]+)"/g),
    ...found(page, /route="([^"]+)"/g),
    ...found(page, /route\.startsWith\("([^"]+)\/"\)/g).map((name) => `${name}/<id>`),
    ...found(code, /\/\^([\w-]+)\\\/\(\\d/g).map((name) => `${name}/<id>`),
  ];
}

const sectionsIn = (code: string): string[] =>
  found(/SECTIONS = \[([^\]]*)\]/.exec(code)?.[1] ?? "", /"([^"]+)"/g).map(
    (name) => `settings/${name}`,
  );

/** The first part after `base` is a form's own name, or the id of a record, which more can follow. */
const partsIn = (code: string, base: string): string[] => [
  ...found(code, /\bid === "([^"]+)"/g).map((name) => `${base}/${name}`),
  ...found(code, /\b(?:more|path\[1\]) === "([^"]+)"/g).map((name) => `${base}/<id>/${name}`),
];

/** The steps of the set-up, whose first one is the page itself. */
const stepsIn = (code: string): string[] =>
  found(code, /\bstep === "([^"]+)"/g).map((name) =>
    name === "welcome" ? "setup" : `setup/${name}`,
  );

/** Where each source file names screens, and the address its names come under. */
const SOURCES: readonly {
  readonly path: string;
  readonly read: (code: string) => string[];
  /** Whether the file names no screen today, though it reads the parts of an address. */
  readonly none?: true;
}[] = [
  { path: `${RENDERER}Root.tsx`, read: pagesIn },
  { path: `${RENDERER}settings/sections.ts`, read: sectionsIn },
  { path: `${RENDERER}profile/ProfilePages.tsx`, read: (code) => partsIn(code, "profile") },
  { path: `${RENDERER}answers/AnswersPages.tsx`, read: (code) => partsIn(code, "answers") },
  { path: `${RENDERER}cvs/CvsScreen.tsx`, read: (code) => partsIn(code, "cv"), none: true },
  {
    path: `${RENDERER}applications/ApplicationsScreen.tsx`,
    read: (code) => partsIn(code, "applications"),
    none: true,
  },
  { path: `${RENDERER}setup/SetupScreen.tsx`, read: stepsIn },
  // These hand the parts on to the files above, and a provider's address shows Providers.
  { path: `${RENDERER}setup/steps.ts`, read: () => [], none: true },
  { path: `${RENDERER}profile/ProfileScreen.tsx`, read: () => [], none: true },
  { path: `${RENDERER}answers/AnswersScreen.tsx`, read: () => [], none: true },
  { path: `${RENDERER}settings/providers/provider-route.ts`, read: () => [], none: true },
];

/** The address of every screen the app draws. */
export function screensIn(sources: readonly TextFile[]): Map<string, string> {
  const screens = new Map<string, string>();
  for (const { path, read } of SOURCES) {
    const file = sources.find((source) => source.path === path);
    for (const screen of read(blankComments(file?.text ?? ""))) screens.set(screen, path);
  }
  return screens;
}

/** The helpers of the end-to-end tests that start the app in the language they are given. */
const STARTS = new Set(["startApp", "appWith", "startOnSettings", "startNewPerson"]);

const isCode = (token: Token | undefined, text: string): boolean =>
  token?.kind !== "string" && token?.text === text;

const endOf = (tokens: readonly Token[], open: number): number =>
  matchingToken(tokens, open, "(", ")");

/** Where the statement at `at` ends: a block, another loop or a call. */
function bodyEnd(tokens: readonly Token[], at: number): number {
  if (isCode(tokens[at], "{")) return matchingToken(tokens, at, "{", "}");
  if (isCode(tokens[at], "for")) return bodyEnd(tokens, endOf(tokens, at + 1) + 1);
  const open = tokens.findIndex((token, i) => i >= at && isCode(token, "("));
  return open === -1 ? tokens.length : endOf(tokens, open);
}

interface Loop {
  /** A name it gives each turn, as `language` in `[language, file]`. */
  readonly name: string;
  /** What that name takes from the list it runs over, where the list writes it. */
  readonly strings: readonly string[];
  readonly from: number;
  readonly to: number;
}

/** The items of the list written at `at`, or none when code after it could change the list. */
function itemsOf(tokens: readonly Token[], at: number): Token[][] {
  if (!isCode(tokens[at], "[")) return [];
  const end = matchingToken(tokens, at, "[", "]");
  if (![")", ";", "as", "satisfies"].some((after) => isCode(tokens[end + 1], after))) return [];
  return partsOf(tokens, at);
}

/** The string an item is, if it is one. */
const own = (item: readonly Token[] | undefined): string[] =>
  item?.[0]?.kind === "string" ? [item[0].text] : [];

/** The string the object `item` gives `key`. */
const givenTo = (item: readonly Token[], key: string | undefined): string[] =>
  own(
    partsOf(item, 0)
      .find(([first]) => first?.text === key)
      ?.slice(2),
  );

/** The names a loop binds, each with the string it takes from an item. */
function bindingsOf(binding: readonly Token[]) {
  if (isCode(binding[0], "["))
    return partsOf(binding, 0).map((part, at) => ({
      name: part[0]?.text ?? "",
      take: (item: readonly Token[]) => own(partsOf(item, 0)[at]),
    }));
  if (isCode(binding[0], "{"))
    return partsOf(binding, 0).map((part) => ({
      name: part[isCode(part[1], ":") ? 2 : 0]?.text ?? "",
      take: (item: readonly Token[]) => givenTo(item, part[0]?.text),
    }));
  const name = binding[0]?.text ?? "";
  const first = (item: readonly Token[]) => (isCode(item[0], "[") ? own(partsOf(item, 0)[0]) : []);
  const language = (item: readonly Token[]) =>
    isCode(item[0], "{") ? givenTo(item, "language") : [];
  // A test can pass the whole setting or take just its language.
  return [
    { name, take: (item: readonly Token[]) => [...own(item), ...first(item), ...language(item)] },
    { name: `${name}.language`, take: language },
    { name: `${name}[0]`, take: first },
  ];
}

function loopsIn(tokens: readonly Token[]): Loop[] {
  return tokens.flatMap((token, at) => {
    if (!isCode(token, "for") || !isCode(tokens[at + 1], "(")) return [];
    const end = endOf(tokens, at + 1);
    const of = tokens.findIndex((one, i) => i > at && i < end && isCode(one, "of"));
    if (of === -1) return [];
    const named = tokens.findIndex(
      (one, i) => isCode(one, "const") && tokens[i + 1]?.text === tokens[of + 1]?.text,
    );
    const isNamed = tokens[of + 1]?.kind === "word" && named !== -1 && of + 2 === end;
    const value = tokens.findIndex((one, i) => i > named && isCode(one, "="));
    const items = itemsOf(tokens, (isNamed ? value : of) + 1);
    return bindingsOf(tokens.slice(at + 3, of)).map(({ name, take }) => ({
      name,
      strings: items.flatMap(take),
      from: end,
      to: bodyEnd(tokens, end + 1),
    }));
  });
}

interface Test {
  readonly opensPreview: boolean;
  /** What the loops run over whose name the test starts the app with. */
  readonly languages: readonly string[];
}

function unwrapped(tokens: readonly Token[]): readonly Token[] {
  let value = tokens;
  while (value.length > 1) {
    if (isCode(value[0], "(") && endOf(value, 0) === value.length - 1) value = value.slice(1, -1);
    else if (isCode(value.at(-2), "as") && isCode(value.at(-1), "const"))
      value = value.slice(0, -2);
    else break;
  }
  return value;
}

function languageName(value: readonly Token[]): string | undefined {
  const [name, access, key, end] = value;
  if (name?.kind !== "word") return undefined;
  if (value.length === 1) return name.text;
  if (value.length === 3 && isCode(access, ".") && isCode(key, "language"))
    return `${name.text}.language`;
  if (value.length !== 4 || !isCode(access, "[") || !isCode(end, "]")) return undefined;
  if (key?.kind === "string" && key.text === "language") return `${name.text}.language`;
  return isCode(key, "0") ? `${name.text}[0]` : undefined;
}

/** A later index or operator can replace the pair or object the call starts with. */
function launchLanguage(second: readonly Token[]): string | undefined {
  const value = unwrapped(second);
  if (isCode(value[0], "{") && matchingToken(value, 0, "{", "}") === value.length - 1) {
    const field = partsOf(value, 0).findLast(([key]) => key?.text === "language") ?? [];
    return languageName(unwrapped(isCode(field[1], ":") ? field.slice(2) : field));
  }
  if (isCode(value[0], "[") && matchingToken(value, 0, "[", "]") === value.length - 1)
    return languageName(unwrapped(partsOf(value, 0)[0] ?? []));
  return languageName(value);
}

function testOf(tokens: readonly Token[], title: string): Test | undefined {
  const at = tokens.findIndex(
    ({ kind, text }, i) => kind === "string" && text === title && isCode(tokens[i - 2], "test"),
  );
  if (at === -1) return undefined;
  const end = endOf(tokens, at - 1);
  const calls = tokens.flatMap(({ kind, text }, i) =>
    kind === "word" && i > at && i < end && isCode(tokens[i + 1], "(") ? [{ text, i }] : [],
  );
  const starts = calls
    .filter(({ text }) => STARTS.has(text))
    .map(({ i }) => ({ i, language: launchLanguage(partsOf(tokens, i + 1)[1] ?? []) }));
  return {
    opensPreview:
      calls.some(({ text }) => text === "openScreen") ||
      tokens.slice(at, end).some(({ kind, text }) => kind === "string" && /#preview\//.test(text)),
    languages: loopsIn(tokens)
      .filter(({ name, from, to }) =>
        starts.some(({ i, language }) => i > from && i < to && language === name),
      )
      .flatMap(({ strings }) => strings),
  };
}

const fault = (file: string, message: string, fix: string): Finding => ({
  check: "journeys",
  file,
  message,
  fix,
});

const LANGUAGES = ["en", "ar"] as const;

function journeyFaults(screen: string, journey: Journey, tests: readonly TextFile[]): Finding[] {
  const path = `${E2E}${journey.file}`;
  const file = tests.find((candidate) => candidate.path === path);
  const test = file === undefined ? undefined : testOf(tokenize(file.text), journey.title);
  if (test === undefined) {
    const message = `The journey of "${screen}" is not in ${journey.file}: ${journey.title}`;
    return [fault(MAP, message, "Name a test of that file by its title, as the file writes it.")];
  }
  if (test.opensPreview) {
    const message = `The journey of "${screen}" opens a preview page: ${journey.title}`;
    return [fault(path, message, "Name a test that opens the app's own screen.")];
  }
  return LANGUAGES.filter((language) => !test.languages.includes(language)).map((language) =>
    fault(
      path,
      `The journey of "${screen}" does not run in "${language}": ${journey.title}`,
      `Loop over ["en", "ar"], and start the app in each with ${[...STARTS].join(", ")}.`,
    ),
  );
}

/** Each file apart from the preview's that reads an address's parts, and that SOURCES leaves out. */
const unknownReaders = (sources: readonly TextFile[]): Finding[] =>
  sources
    .filter(({ path }) => path.startsWith(RENDERER) && !path.startsWith(`${RENDERER}preview/`))
    .filter(({ path }) => !SOURCES.some((source) => source.path === path))
    .filter(({ text }) => /\broute\s*\.split\(|\bpath\[\d\] ===/.test(blankComments(text)))
    .map(({ path }) =>
      fault(
        path,
        "It reads the parts of an address, and the check does not read it.",
        "Add it to SOURCES in checks/journeys.ts, with the address its screens come under.",
      ),
    );

export function findJourneyFaults(
  sources: readonly TextFile[],
  tests: readonly TextFile[],
  journeys: Readonly<Record<string, Journey>>,
): Finding[] {
  const screens = screensIn(sources);
  const silent = SOURCES.filter(
    ({ path, none }) => none === undefined && ![...screens.values()].includes(path),
  );
  return [
    ...unknownReaders(sources),
    ...silent.map(({ path }) =>
      fault(path, "The check finds no screen in it.", "Update SOURCES in checks/journeys.ts."),
    ),
    ...[...screens]
      .filter(([screen]) => !Object.hasOwn(journeys, screen))
      .map(([screen, path]) =>
        fault(path, `The screen "${screen}" has no journey.`, `Write one, and name it in ${MAP}.`),
      ),
    ...Object.entries(journeys).flatMap(([screen, journey]) =>
      screens.has(screen)
        ? journeyFaults(screen, journey, tests)
        : [fault(MAP, `The app has no screen "${screen}".`, "Remove the line.")],
    ),
  ];
}
