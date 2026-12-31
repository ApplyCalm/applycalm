import { existsSync, readFileSync } from "node:fs";
import { JOURNEYS } from "../apps/desktop/tests/e2e/journeys.ts";
import { findAgentsFileFaults } from "./agents-file.ts";
import { findNameFaults } from "./file-names.ts";
import { findGuardCoverageFaults, GUARD, guardLcov } from "./guard-coverage.ts";
import { findJourneyFaults } from "./journeys.ts";
import { findLayerFaults, isLayerSource, readPackageExports } from "./layers.ts";
import { namedPaths, printFindings, readList, repositoryFiles, type Finding } from "./lib.ts";
import { findLayoutFaults, isAppCode } from "./logical-layout.ts";
import { findMessageFaults, isMessageFile, isSourceFile } from "./messages.ts";
import { changedFromMain, findMigrationFaults, MIGRATIONS } from "./migrations.ts";
import { findHookFaults, findLanguageFaults } from "./one-language.ts";
import { findOwnerFaults, OWNERS } from "./owners.ts";
import { findPageImportFaults } from "./page-imports.ts";
import { findPinFaults } from "./pins.ts";
import { findScreenTextFaults, isScreenCode } from "./screen-text.ts";
import { findSteadyTestFaults, isAppTest } from "./steady-tests.ts";
import { findTempFolderFaults } from "./temp-folders.ts";
import { findThemeTokenFaults, THEME_STYLESHEET } from "./theme-tokens.ts";
import { findTokenFaults, isTokenCode } from "./tokens.ts";
import { findToolSchemaFaults, HARNESS_SRC } from "./tool-schemas.ts";
import { findProgressFaults } from "./progress.ts";
import { entriesOf, findUnusedDependencies, findUnusedExports, installedPeers } from "./unused.ts";

const read = (path: string): string => readFileSync(path, "utf8");

/** The scripts of the root package.json, with the command of each. */
function scriptsOf(): ReadonlyMap<string, string> {
  const manifest: unknown = JSON.parse(read("package.json"));
  if (typeof manifest !== "object" || manifest === null || !("scripts" in manifest))
    return new Map();
  return new Map(
    Object.entries(manifest.scripts ?? {}).map(([name, command]) => [name, String(command)]),
  );
}

function findMissingListEntries(listPath: string, entries: readonly string[]): Finding[] {
  return entries
    .filter((entry) => !existsSync(entry))
    .map((entry) => ({
      check: "lists",
      file: listPath,
      message: `It names "${entry}", which does not exist.`,
      fix: "Remove the line, or correct the path.",
    }));
}

const files = repositoryFiles().filter((file) => existsSync(file));
const approved = readList("approved-dependencies.txt");
const skipList = readList("checks/skip-list.txt");
const judgePaths = readList("checks/judge-paths.txt");
const scripts = scriptsOf();

const findings: Finding[] = [
  ...files
    .filter((file) => file.endsWith("package.json"))
    .flatMap((file) => findPinFaults(file, read(file), approved)),
  ...findLanguageFaults(files, skipList),
  // GitHub's checkout leaves the design pictures out, and Windows still has to hold their names.
  ...findNameFaults(namedPaths()),
  ...files
    .filter((file) => file.startsWith(".githooks/"))
    .flatMap((file) => findHookFaults(file, read(file), scripts)),
  ...findProgressFaults(read("PROGRESS.md")),
  ...findMessageFaults(
    files.filter(isMessageFile).map((path) => ({ path, text: read(path) })),
    files.filter(isSourceFile).map((path) => ({ path, text: read(path) })),
  ),
  ...findScreenTextFaults(files.filter(isScreenCode).map((path) => ({ path, text: read(path) }))),
  ...findLayoutFaults(files.filter(isAppCode).map((path) => ({ path, text: read(path) }))),
  ...findTokenFaults(files.filter(isTokenCode).map((path) => ({ path, text: read(path) }))),
  ...findSteadyTestFaults(files.filter(isAppTest).map((path) => ({ path, text: read(path) }))),
  ...findTempFolderFaults(files.filter(isAppTest).map((path) => ({ path, text: read(path) }))),
  ...findJourneyFaults(
    files.filter(isScreenCode).map((path) => ({ path, text: read(path) })),
    files.filter((file) => file.endsWith(".e2e.ts")).map((path) => ({ path, text: read(path) })),
    JOURNEYS,
  ),
  ...findAgentsFileFaults(read("AGENTS.md"), files, [...scripts.keys()]),
  ...findMigrationFaults(
    files.filter((file) => file.startsWith(MIGRATIONS)).map((path) => ({ path, text: read(path) })),
    changedFromMain(),
  ),
  ...findGuardCoverageFaults(
    files.filter((file) => file.startsWith(GUARD) && file.endsWith(".ts")),
    guardLcov(),
  ),
  ...findToolSchemaFaults(
    files
      .filter((file) => file.startsWith(HARNESS_SRC) && file.endsWith(".ts"))
      .map((path) => ({ path, text: read(path) })),
  ),
  ...findLayerFaults(
    files.filter(isLayerSource).map((path) => ({ path, text: read(path) })),
    readPackageExports(
      files
        .filter((file) => file.endsWith("package.json"))
        .map((path) => ({ path, text: read(path) })),
    ),
  ),
  ...findPageImportFaults(
    files.filter(isLayerSource).map((path) => ({ path, text: read(path) })),
    files
      .filter((file) => file.endsWith("package.json"))
      .map((path) => ({ path, text: read(path) })),
  ),
  ...findUnusedExports(
    files.filter((file) => /\.tsx?$/.test(file)).map((path) => ({ path, text: read(path) })),
    entriesOf(
      files
        .filter((file) => file.endsWith("package.json"))
        .map((path) => ({ path, text: read(path) })),
    ),
  ),
  ...findUnusedDependencies(
    files
      .filter((file) => /\.(?:tsx?|json|css)$/.test(file))
      .map((path) => ({ path, text: read(path) })),
    installedPeers,
  ),
  ...(existsSync(THEME_STYLESHEET)
    ? findThemeTokenFaults(THEME_STYLESHEET, read(THEME_STYLESHEET))
    : [
        {
          check: "theme-tokens",
          file: THEME_STYLESHEET,
          message: "Theme stylesheet is missing.",
          fix: `Restore ${THEME_STYLESHEET} or update THEME_STYLESHEET.`,
        },
      ]),
  ...findMissingListEntries("checks/skip-list.txt", skipList),
  ...findMissingListEntries("checks/judge-paths.txt", judgePaths),
  ...findOwnerFaults(read(OWNERS), judgePaths),
];

printFindings(findings);
if (findings.length > 0) process.exit(1);
console.log(`Repository checks passed on ${files.length} files.`);
