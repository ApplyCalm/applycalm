import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { textOf } from "@applycalm/resume-engine/extract";
import { freshFolder, LIMIT } from "./app.ts";
import { PRINT_CVS, type PrintCvName } from "./print-cvs.ts";

const here = dirname(fileURLToPath(import.meta.url));
const electron: unknown = createRequire(join(here, "..", "..", "package.json"))("electron");

/** The PDF that print-host.ts prints from the CV of this name, in real Electron. */
async function printed(name: PrintCvName): Promise<Uint8Array> {
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const output = join(freshFolder(`print-${name}`), "cv.pdf");
  // The tests run on Electron's Node, and the print needs Electron itself.
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  const child = spawn(electron, [join(here, "print-host.ts"), name, output], {
    stdio: ["ignore", "ignore", "pipe"],
    env,
  });
  let errors = "";
  child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  const code = await new Promise<number | null>((done) => child.once("exit", done));
  assert.equal(code, 0, errors);
  return new Uint8Array(readFileSync(output));
}

const pageCount = (pdf: Uint8Array) =>
  [
    ...Buffer.from(pdf)
      .toString("latin1")
      .matchAll(/\/Type\s*\/Page(?!s)/g),
  ].length;

/** Every line in the text, in this order, however the reader broke or spaced them. */
function assertInOrder(text: string, lines: readonly string[]) {
  const flat = text.replace(/\s+/g, " ");
  let from = 0;
  for (const line of lines) {
    const at = flat.indexOf(line, from);
    assert.ok(at >= from, `"${line}" is missing or out of order`);
    from = at + line.length;
  }
}

void test(
  "an English CV prints as text a reader gets whole and in order, over two pages",
  LIMIT,
  async () => {
    const cv = PRINT_CVS.english;
    const pdf = await printed("english");
    assert.equal(pageCount(pdf), 2);
    const [experience, education] = cv.sections;
    assert.ok(experience !== undefined && education !== undefined);
    // A job's title, organisation and dates read as one line, so a reader keeps them together.
    const jobs = [...experience.entries, ...education.entries].flatMap((entry) => [
      `${entry.title} ${entry.org} ${entry.dates}`,
      ...entry.bullets,
    ]);
    assertInOrder(await textOf({ kind: "pdf", bytes: pdf }), [
      cv.name,
      cv.title,
      ...cv.contact,
      cv.summary,
      experience.heading,
      ...jobs.slice(0, -1),
      education.heading,
      ...jobs.slice(-1),
      cv.skillsHeading,
      ...cv.skills,
    ]);
  },
);

void test("text from the profile prints as text, never as markup", LIMIT, async () => {
  const text = await textOf({ kind: "pdf", bytes: await printed("hostile") });
  assert.match(text, /Wrote <b>bold<\/b> & <img src="https:\/\/example\.com\/x\.png">/);
});

void test("an Arabic CV prints in the Arabic face the page carries", LIMIT, async () => {
  const pdf = Buffer.from(await printed("arabic")).toString("latin1");
  assert.match(pdf, /\/BaseFont\s*\/[A-Z]{6}\+IBMPlexSansArabic/);
  assert.match(pdf, /\/BaseFont\s*\/[A-Z]{6}\+IBMPlexSans-/);
});
