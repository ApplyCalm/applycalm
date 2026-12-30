import assert from "node:assert/strict";
import { test } from "node:test";
import { findMigrationFaults } from "../migrations.ts";

const PATH = "packages/core/src/migrations/0011_notes.ts";

/** A migration file that runs `statements`, one `sql` template each. */
const migration = (...statements: string[]) =>
  [
    "// Notes on an application. A comment may say drop or rename freely.",
    'import { Effect } from "effect";',
    'import { SqlClient } from "effect/sql";',
    "",
    "export default Effect.gen(function* () {",
    "  const sql = yield* SqlClient.SqlClient;",
    ...statements.map((statement) => `  yield* sql\`\n    ${statement}\n  \`;`),
    "});",
  ].join("\n");

const messagesOf = (text: string, changed: readonly { status: string; path: string }[] = []) =>
  findMigrationFaults([{ path: PATH, text }], changed).map(
    (finding) => `${finding.file}: ${finding.message}`,
  );

void test("a migration that adds a table, a column and rows passes", () => {
  const text = migration(
    "CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL)",
    "ALTER TABLE applications ADD COLUMN note_id INTEGER REFERENCES notes (id)",
    "UPDATE applications SET note_id = NULL",
  );
  assert.deepEqual(messagesOf(text), []);
});

void test("a migration that drops or renames is a fault, statement by statement", () => {
  const text = migration(
    "DROP TABLE notes",
    "ALTER TABLE applications RENAME COLUMN role_title TO role",
    "alter table applications drop column note_id",
  );
  assert.deepEqual(messagesOf(text), [
    `${PATH}: It runs DROP: "DROP TABLE notes".`,
    `${PATH}: It runs RENAME: "ALTER TABLE applications RENAME COLUMN role_title TO role".`,
    `${PATH}: It runs DROP: "alter table applications drop column note_id".`,
  ]);
});

void test("a migration main holds that this branch changes or removes is a fault", () => {
  const changed = [
    { status: "M", path: "packages/core/src/migrations/0004_entry_role.ts" },
    { status: "D", path: "packages/core/src/migrations/0005_cvs.ts" },
    { status: "A", path: PATH },
  ];
  assert.deepEqual(messagesOf(migration(), changed), [
    "packages/core/src/migrations/0004_entry_role.ts: It changes a migration main holds.",
    "packages/core/src/migrations/0005_cvs.ts: It removes a migration main holds.",
  ]);
});

void test("a sql template with a space before its backtick is read too", () => {
  const text = `${migration()}\nexport const late = Effect.gen(function* () {\n  yield* sql \`DROP TABLE notes\`;\n});`;
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("drop or rename in quotes or a comment of the SQL is data, and passes", () => {
  const text = migration(
    `CREATE TABLE notes (text TEXT DEFAULT 'drop', "rename" TEXT) -- drop it later\n    /* rename */`,
  );
  assert.deepEqual(messagesOf(text), []);
});

void test("a statement after an escaped backtick in a sql template is still read", () => {
  const text = migration("-- Remove the \\`legacy\\` table.\n    DROP TABLE legacy");
  assert.deepEqual(messagesOf(text), [
    `${PATH}: It runs DROP: "-- Remove the \\\`legacy\\\` table. DROP TABLE legacy".`,
  ]);
});

void test("a statement in a comment of several lines runs nothing, and one after it does", () => {
  const note = "  /*\n  sql`DROP TABLE notes`\n  and more\n  */\n";
  const after = (code: string) =>
    messagesOf(
      `${migration()}\nexport const late = Effect.gen(function* () {\n${note}${code}\n});`,
    );
  assert.deepEqual(after("  yield* sql`SELECT 1`;"), []);
  assert.deepEqual(after("  yield* sql`DROP TABLE legacy`;"), [
    `${PATH}: It runs DROP: "DROP TABLE legacy".`,
  ]);
});

void test("a sql template inside another's ${…} is read too, past an escaped backtick", () => {
  const nested = `  yield* sql\`SELECT 1 -- \\\`note\\\`\n    WHERE 1 = \${(yield* sql\`DROP TABLE legacy\`).length}\`;`;
  const text = `${migration()}\nexport const late = Effect.gen(function* () {\n${nested}\n});`;
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE legacy".`]);
});

void test("the SQL after a ${…} that holds a sql template is read too", () => {
  const text = migration(
    "UPDATE notes SET text = ${(yield* sql`SELECT 1`).length};\n    DROP TABLE legacy",
  );
  assert.deepEqual(messagesOf(text), [
    `${PATH}: It runs DROP: "UPDATE notes SET text = \${(yield* sql\`…\`).length}; DROP TABLE legacy".`,
  ]);
});

void test("the code of a ${…} in a sql template is read too, as main read it", () => {
  const text = migration(
    "ALTER TABLE notes ${sql.unsafe(DROP)}",
    "SELECT ${sql.unsafe(`RENAME TABLE notes TO old_notes`)}",
  );
  assert.deepEqual(messagesOf(text), [
    `${PATH}: It runs DROP: "ALTER TABLE notes \${sql.unsafe(DROP)}".`,
    `${PATH}: It runs RENAME: "SELECT \${sql.unsafe(\`RENAME TABLE notes TO old_notes\`)}".`,
  ]);
});

void test("a brace or a backtick in a string of a ${…} does not end it", () => {
  for (const quoted of ['"{"', "'}'", '"`"', '"x"']) {
    const text = migration(`SELECT \${${quoted}}`, "DROP TABLE legacy");
    assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE legacy".`], quoted);
  }
});

void test("an apostrophe in a comment of a ${…} hides no later statement, as main's pattern finds it", () => {
  const nested = [
    "  yield* sql`SELECT ${",
    "    // the person's rows",
    "    rows",
    "  }`;",
    "  yield* sql`DROP TABLE legacy`;",
    "  yield* sql`UPDATE notes SET text = 'x'`;",
  ].join("\n");
  const text = `${migration()}\nexport const late = Effect.gen(function* () {\n${nested}\n});`;
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE legacy".`]);
});

void test("a JavaScript comment or a regular expression in a ${…} hides no nested statement", () => {
  const shapes = [
    "  yield* sql`SELECT 1 -- \\`note\\` ${/* don't */ (yield* sql`DROP TABLE legacy`).length}`;",
    '  yield* sql`SELECT 1 -- \\`note\\` ${/[}]/.test("}") ? (yield* sql`DROP TABLE legacy`).length : 0}`;',
  ];
  for (const nested of shapes) {
    const text = `${migration()}\nexport const late = Effect.gen(function* () {\n${nested}\n});`;
    assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE legacy".`], nested);
  }
});

// Found by Gemini on the council for #112: the apostrophe sent the reader past the later template,
// whose escaped backtick also ends main's pattern before its DROP.
void test("a quote in a comment or a pattern of a ${…} hides no later statement that main's pattern cuts short", () => {
  for (const code of ["// the person's rows", "/* the person's rows */", "/'/.test(rows)"]) {
    const nested = [
      "  yield* sql`SELECT ${",
      `    ${code}`,
      "    rows",
      "  }`;",
      "  yield* sql`-- see \\`notes\\`",
      "DROP TABLE legacy`;",
      "  yield* sql`UPDATE notes SET text = 'x'`;",
    ].join("\n");
    const text = `${migration()}\nexport const late = Effect.gen(function* () {\n${nested}\n});`;
    assert.deepEqual(
      messagesOf(text),
      [`${PATH}: It runs DROP: "-- see \\\`notes\\\` DROP TABLE legacy".`],
      code,
    );
  }
});

void test("a sql template the reader cannot see the end of is reported", () => {
  const text = `${migration()}\nexport const late = sql\`SELECT \${rows`;
  assert.deepEqual(messagesOf(text), [
    `${PATH}: A sql template of it runs to the end of the file, so what it runs cannot be read.`,
  ]);
});

void test("a sql template in a comment of the code runs nothing", () => {
  const notes = "// As sql`DROP TABLE notes` would.\n/* sql`ALTER TABLE a RENAME TO b` */";
  assert.deepEqual(messagesOf(`${notes}\n${migration("SELECT 1")}`), []);
  assert.equal(messagesOf(`${notes}\n${migration("DROP TABLE notes")}`).length, 1);
});

void test("a line of a multiline string cannot hide a later migration statement", () => {
  for (const line of ["* note", "/* note"]) {
    const text = `const example = \`first\n${line}\nlast\`;\n${migration("DROP TABLE notes")}`;
    assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`], line);
  }
});

void test("a star at the start of a generator method is not a comment", () => {
  const text = "const steps = {\n  * up() { yield* sql`DROP TABLE notes`; }\n};";
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("comment marks in separate strings cannot hide the operation between them", () => {
  const text = [
    "const first = `example\n/*`;",
    "yield* sql`ALTER TABLE notes RENAME TO work`;",
    "const last = `end\n*/`;",
  ].join("\n");
  assert.deepEqual(messagesOf(text), [
    `${PATH}: It runs RENAME: "ALTER TABLE notes RENAME TO work".`,
  ]);
});

void test("a pattern in the code hides no statement after it", () => {
  const read = `if (enabled) /[/*]/.exec(name);\n${migration("DROP TABLE notes")}`;
  assert.equal(messagesOf(read).length, 1);
});

void test("a pattern and a later comment cannot hide the operation between them", () => {
  const text = "if (enabled) /[/*]/.exec(name);\nyield* sql`DROP TABLE notes`;\n/* end */";
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("an unfinished comment does not excuse a destructive statement", () => {
  const text = "/* no closing mark\nyield* sql`DROP TABLE notes`;";
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("a line comment ends at each TypeScript line break", () => {
  for (const end of ["\n", "\r\n", "\r", "\u2028", "\u2029"]) {
    const text = `// example${end}yield* sql\`DROP TABLE notes\`;`;
    assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`], end);
  }
});

void test("a backtick in a pattern cannot turn two strings into a comment", () => {
  const text = [
    "if (enabled) /`/.exec(name);",
    "const first = `example\n/*`;",
    "yield* sql`DROP TABLE notes`;",
    "const last = `end\n*/`;",
  ].join("\n");
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("a statement in an interpolation between comment marks still counts", () => {
  const text = [
    "if (enabled) /`/.exec(name);",
    "const example = `first",
    "/* ${(yield* sql`DROP TABLE notes`).length} */",
    "last`;",
  ].join("\n");
  assert.deepEqual(messagesOf(text), [`${PATH}: It runs DROP: "DROP TABLE notes".`]);
});

void test("a comment that ends before the sql on its line hides no statement", () => {
  for (const line of [
    "/* old */ yield* sql`DROP TABLE notes`;",
    "/* An old\n * table. */ yield* sql`DROP TABLE notes`;",
    "/* An old table.\n */ yield* sql`DROP TABLE notes`;",
    "const steps = {\n  *up() { yield* sql`DROP TABLE notes`; } };",
  ])
    assert.equal(messagesOf(line).length, 1, line);
});
