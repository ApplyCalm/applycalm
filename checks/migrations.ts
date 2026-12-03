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

/**
 * Each SQL statement of a migration's `sql` templates, as written. An escaped backtick, as in a
 * comment of the SQL, does not end the template.
 */
const statements = (text: string): string[] =>
  [...text.matchAll(/\bsql\s*`((?:\\[\s\S]|[^`\\])*)`/g)].map((match) => match[1] ?? "");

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
