// AGENTS.md rule 25 and ENGINEERING §2.3: every screen has a journey that runs in English and in
// Arabic. The screens come from the app's own source, and apps/desktop/tests/e2e/journeys.ts names
// the test of each.
import type { Journey } from "../apps/desktop/tests/e2e/journeys.ts";
import { blankComments } from "./lexer.ts";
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
  // These two hand the parts on to the files above, and a provider's address shows Providers.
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

/** The statement of `text` around `offset`, from a line with no indent to the next such line. */
function statementAt(text: string, offset: number): string {
  const starts = [...text.matchAll(/^[^\s)}\]]/gm)].map(({ index }) => index);
  const from = starts.findLast((start) => start <= offset) ?? 0;
  return text.slice(from, starts.find((start) => start > offset) ?? text.length);
}

interface Test {
  readonly code: string;
  /** What its loops run over, each list as the file writes it. */
  readonly lists: readonly string[];
}

function testOf(text: string, title: string): Test | undefined {
  const quoted = [`"${title}"`, `\`${title}\``].map((name) => text.indexOf(name));
  const at = quoted.find((index) => index !== -1);
  if (at === undefined) return undefined;
  const code = statementAt(text, at);
  const named = found(code, /\bof ([A-Z_]+)\)/g).map((name) => text.indexOf(`const ${name} = `));
  return {
    code,
    lists: [
      ...found(code, /\bof (\[[\s\S]*?\])(?: as const)?\)/g),
      ...named.filter((index) => index !== -1).map((index) => statementAt(text, index)),
    ],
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
  const test = file === undefined ? undefined : testOf(blankComments(file.text), journey.title);
  if (test === undefined) {
    const message = `The journey of "${screen}" is not in ${journey.file}: ${journey.title}`;
    return [fault(MAP, message, "Name a test of that file by its title, as the file writes it.")];
  }
  if (/\bopenScreen\(|#preview\//.test(test.code)) {
    const message = `The journey of "${screen}" opens a preview page: ${journey.title}`;
    return [fault(path, message, "Name a test that opens the app's own screen.")];
  }
  const runsIn = (language: string) => test.lists.some((list) => list.includes(`"${language}"`));
  return LANGUAGES.filter((language) => !runsIn(language)).map((language) =>
    fault(
      path,
      `The journey of "${screen}" does not run in "${language}": ${journey.title}`,
      'Run it for each language of ["en", "ar"].',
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
