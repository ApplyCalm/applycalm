// A migration only adds (CHECKS.md, "Migrations only add"): a person's workspace holds their data,
// and an app that drops, renames or rewrites what an older copy made can lose it.
import { blankComments } from "./lexer.ts";
import { changedFiles, git, type Finding } from "./lib.ts";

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
  /** Whether a template ran to the end of the text, so the reading went astray. */
  unended: boolean;
}

/**
 * Reads a template from just after its opening backtick to its end, and answers its text. An
 * escaped backtick, as in a comment of the SQL, does not end it.
 */
function template(reading: Reading): string {
  let body = "";
  while (reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    reading.at += 1;
    if (char === "`") return body;
    if (char === "$" && reading.text.charAt(reading.at) === "{") {
      reading.at += 1;
      body += `\${${interpolation(reading)}}`;
    } else {
      const escaped = char === "\\" ? reading.text.charAt(reading.at) : "";
      reading.at += escaped.length;
      body += char + escaped;
    }
  }
  reading.unended = true;
  return body;
}

/** Reads a string of a `${…}`'s code from just after its opening `quote`, and answers it all. */
function quoted(reading: Reading, quote: string): string {
  let text = quote;
  while (reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    const escaped = char === "\\" ? reading.text.charAt(reading.at + 1) : "";
    reading.at += 1 + escaped.length;
    text += char + escaped;
    if (char === quote) return text;
  }
  return text;
}

/** Reads past a comment of a `${…}`'s code from just after its first `/`, up to a newline. */
function comment(reading: Reading): void {
  const block = reading.text.charAt(reading.at) === "*";
  const end = reading.text.indexOf(block ? "*/" : "\n", reading.at + 1);
  reading.at = end === -1 ? reading.text.length : end + (block ? 2 : 0);
}

// A `/` first in the code, or after one of these, starts a pattern rather than a division.
const BEFORE_PATTERN = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\breturn|\btypeof)\s*$/;

/** Reads past a pattern of a `${…}`'s code from just after its opening `/`. */
function pattern(reading: Reading): void {
  let inClass = false;
  while (reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    reading.at += char === "\\" ? 2 : 1;
    if (char === "[") inClass = true;
    else if (char === "]") inClass = false;
    else if ((char === "/" && !inClass) || char === "\n") return;
  }
}

/**
 * Reads a `${…}` to its closing brace, and answers its code, which the statement runs too. A `sql`
 * template inside it is a statement of its own, run first, so the code keeps only its place. A
 * brace, backtick or quote in a string, comment or pattern of the code ends nothing, and a comment
 * or pattern is kept as a space, as it runs no SQL.
 */
function interpolation(reading: Reading): string {
  let depth = 1;
  let code = "";
  while (reading.at < reading.text.length) {
    const char = reading.text.charAt(reading.at);
    const next = reading.text.charAt(reading.at + 1);
    reading.at += 1;
    if (char === "`") code += `\`${inner(reading)}\``;
    else if (char === '"' || char === "'") code += quoted(reading, char);
    else if (char === "/" && (next === "/" || next === "*")) {
      comment(reading);
      code += " ";
    } else if (char === "/" && BEFORE_PATTERN.test(code)) {
      pattern(reading);
      code += " ";
    } else if (char === "}" && depth === 1) return code;
    else {
      depth += char === "{" ? 1 : char === "}" ? -1 : 0;
      code += char;
    }
  }
  return code;
}

/** A template inside a `${…}`: its text, or, for a `sql` one, its place, as it is kept apart. */
function inner(reading: Reading): string {
  const sql = /\bsql\s*$/.test(reading.text.slice(0, reading.at - 1));
  const body = template(reading);
  if (!sql) return body;
  reading.statements.push(body);
  return "…";
}

const NOTE = /^[\t ]*(?:\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?\*\/)/gm;
const EXAMPLE = /^[^`]*\bsql\s*`[^`]*`[^`]*$/;

// A slash in a pattern can fool the lexer. Skip only a standalone comment both readers agree on,
// with one plain SQL example. Another backtick or an interpolation could lead back into live code.
function withoutNotes(text: string): string {
  const code = blankComments(text);
  return text.replaceAll(NOTE, (note, at: number) => {
    if (!EXAMPLE.test(note) || note.includes("${")) return note;
    const masked = code.slice(at, at + note.length);
    return masked.trim() === "" ? masked : note;
  });
}

/** Each SQL statement of a migration's `sql` templates, as written, nested ones first. */
function statements(text: string): Reading {
  const reading: Reading = { text, at: 0, statements: [], unended: false };
  const start = /\bsql\s*`/g;
  for (let found = start.exec(text); found !== null; found = start.exec(text)) {
    reading.at = start.lastIndex;
    reading.statements.push(template(reading));
    start.lastIndex = reading.at;
  }
  return reading;
}

/** Each statement as main's check read it: a `sql` template up to its next backtick. */
const plainStatements = (text: string): string[] =>
  [...text.matchAll(/\bsql\s*`([^`]*)`/g)].map((match) => match[1] ?? "");

// A word in quotes or in a comment is data or a note, not what the statement runs.
const QUOTED_OR_NOTE = /'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\//g;

// Main's reading runs beside the reader, so a shape the reader misreads is still found as main found
// it. A statement both read alike is reported once.
function dropsOrRenames(path: string, source: string): Finding[] {
  const text = withoutNotes(source);
  const reading = statements(text);
  const found = [...reading.statements, ...plainStatements(text)].flatMap((statement) => {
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
  const unread = reading.unended
    ? [
        fault(
          path,
          "A sql template of it runs to the end of the file, so what it runs cannot be read.",
          "Close the template, or write the code of its ${…} more plainly.",
        ),
      ]
    : [];
  return [...unread, ...new Map(found.map((finding) => [finding.message, finding])).values()];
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
  return changedFiles(
    git(["diff", "--no-renames", "--name-status", "-z", "origin/main", "--", MIGRATIONS]),
  );
}
