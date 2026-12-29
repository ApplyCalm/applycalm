// Draws a PDF's pages in real Electron, as a phone gets them (main/pdf-page.ts), for the tests.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Schema } from "effect";
import { freshFolder } from "./app.ts";
import { runsInElectron } from "./electron-host.ts";

// The test build's own copy of the hidden page.
const FILES = join(import.meta.dirname, "../../dist/dev-test/pdf-page");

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
  const folder = freshFolder(`draw-${name}`);
  const [file, output] = [join(folder, "file.pdf"), join(folder, "pages.json")];
  writeFileSync(file, pdf);
  await runsInElectron("pdf-page-host.ts", file, FILES, output);
  const all = readPages(JSON.parse(readFileSync(output, "utf8")));
  return {
    pages: all.flatMap((one) => (typeof one === "string" ? [] : [one])),
    after: all.find((one) => typeof one === "string"),
  };
}
