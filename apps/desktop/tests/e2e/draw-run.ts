// Draws a PDF's pages in real Electron, as a phone gets them (main/pdf-page.ts), for the tests.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Schema } from "effect";
import { freshFolder } from "./app.ts";

const desktop = join(import.meta.dirname, "../..");
// The test build's own copy of the hidden page.
const FILES = join(desktop, "dist", "dev-test", "pdf-page");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");

const Drawn = Schema.Struct({
  pages: Schema.Int,
  width: Schema.Int,
  height: Schema.Int,
  jpeg: Schema.String,
  text: Schema.String,
  /** The share of the picture that is dark, from 0 to 1. */
  dark: Schema.Finite,
});
const readPages = Schema.decodeUnknownSync(Schema.Array(Schema.Union([Drawn, Schema.String])));

/** The pages of `pdf` as pictures, and the word that comes in place of the page after the last. */
export async function drawnPages(name: string, pdf: Uint8Array) {
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = freshFolder(`draw-${name}`);
  const [file, output] = [join(folder, "file.pdf"), join(folder, "pages.json")];
  writeFileSync(file, pdf);
  // The tests run on Electron's Node, and the drawing needs Electron itself.
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  const child = spawn(
    electron,
    [join(import.meta.dirname, "pdf-page-host.ts"), file, FILES, output],
    { stdio: ["ignore", "ignore", "pipe"], env },
  );
  let errors = "";
  child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  const code = await new Promise<number | null>((done) => child.once("exit", done));
  assert.equal(code, 0, errors);
  const all = readPages(JSON.parse(readFileSync(output, "utf8")));
  return {
    pages: all.flatMap((one) => (typeof one === "string" ? [] : [one])),
    after: all.find((one) => typeof one === "string"),
  };
}
