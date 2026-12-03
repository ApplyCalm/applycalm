// A migration only adds (CHECKS.md, "Migrations only add"): a person's workspace holds their data,
// and an app that drops, renames or rewrites what an older copy made can lose it.
import { git, lines, type Finding } from "./lib.ts";

export const MIGRATIONS = "packages/core/src/migrations/";

interface Changed {
  readonly status: string;
  readonly path: string;
}

const fault = (file: string, message: string, fix: string): Finding => ({
  check: "migrations",
  file,
  message,
  fix,
});

/** Where a reading of a migration's text has come to, and the statements it has found. */
interface Reading {
  readonly text: string;
  at: number;
  readonly statements: string[];
}

/**
 * Reads a template from just after its opening backtick to its end, and answers its text with each
 * `${…}` in its place. An escaped backtick, as in a comment of the SQL, does not end it.
 */
function template(reading: Reading): string {
  let body = "";
  while (reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    reading.at += 1;
    if (char === "`") return body;
    if (char === "$" && reading.text.charAt(reading.at) === "{") {
      reading.at += 1;
      interpolation(reading);
      body += "${…}";
    } else {
      const escaped = char === "\\" ? reading.text.charAt(reading.at) : "";
      reading.at += escaped.length;
      body += char + escaped;
    }
  }
  return body;
}

/** Reads a `${…}` to its closing brace. A `sql` template inside it is a statement, run first. */
function interpolation(reading: Reading): void {
  let depth = 1;
  while (depth > 0 && reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    reading.at += 1;
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === "`") inner(reading);
  }
}

function inner(reading: Reading): void {
  const sql = /\bsql\s*$/.test(reading.text.slice(0, reading.at - 1));
  const body = template(reading);
  if (sql) reading.statements.push(body);
}

/** Each SQL statement of a migration's `sql` templates, as written, nested ones first. */
function statements(text: string): string[] {
  const reading: Reading = { text, at: 0, statements: [] };
  const start = /\bsql\s*`/g;
  for (let found = start.exec(text); found !== null; found = start.exec(text)) {
    reading.at = start.lastIndex;
    reading.statements.push(template(reading));
    start.lastIndex = reading.at;
  }
  return reading.statements;
}

// A word in quotes or in a comment is data or a note, not what the statement runs.
const QUOTED_OR_NOTE = /'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\//g;

function dropsOrRenames(path: string, text: string): Finding[] {
  return statements(text).flatMap((statement) => {
    const word = /\b(drop|rename)\b/i.exec(statement.replaceAll(QUOTED_OR_NOTE, " "))?.[1];
    if (word === undefined) return [];
    return [
      fault(
        path,
        `It runs ${word.toUpperCase()}: "${statement.replaceAll(/\s+/g, " ").trim()}".`,
        "A migration only adds. Keep the old table or column, and add the new one beside it.",
      ),
    ];
  });
}

function mergedChanged({ status, path }: Changed): Finding[] {
  const fix = "Leave it as main holds it, and make the change in a new migration.";
  if (status === "M") return [fault(path, "It changes a migration main holds.", fix)];
  if (status === "D") return [fault(path, "It removes a migration main holds.", fix)];
  return [];
}

/** The faults of `files`, the migrations, and of `changed`, each migration that differs from main. */
export function findMigrationFaults(
  files: readonly { path: string; text: string }[],
  changed: readonly Changed[],
): Finding[] {
  return [
    ...files.flatMap(({ path, text }) => dropsOrRenames(path, text)),
    ...changed.flatMap(mergedChanged),
  ];
}

/** Each migration this working tree adds, changes or removes from what `origin/main` holds. */
export function changedFromMain(): Changed[] {
  const diff = git(["diff", "--no-renames", "--name-status", "origin/main", "--", MIGRATIONS]);
  return lines(diff).map((line) => {
    const [status = "", path = ""] = line.split("\t");
    return { status, path };
  });
}
