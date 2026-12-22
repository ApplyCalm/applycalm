// The packed Mac app: what the build corrects in it before it is signed, and checks at the end.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const APP = "ApplyCalm.app";
const ARBITRARY_LOADS = /(<key>NSAllowsArbitraryLoads<\/key>\s*)<(true|false)\/>/;

const infoOf = (app: string): string => join(app, "Contents", "Info.plist");

function readInfo(app: string): string {
  const text = readFileSync(infoOf(app), "utf8");
  if (!text.startsWith("<?xml")) throw new Error(`${infoOf(app)} is no XML property list.`);
  return text;
}

/**
 * Turns NSAllowsArbitraryLoads off, which electron-builder turns on in every app. Chromium loads
 * pages with network code of its own, so plain http pages still open in the built-in browser.
 */
export function tightenTransport(app: string): void {
  writeFileSync(infoOf(app), readInfo(app).replace(ARBITRARY_LOADS, "$1<false/>"));
}

/** Fails when `app` lets macOS's own network code load any plain http address. */
export function checkTransport(app: string): void {
  if (ARBITRARY_LOADS.exec(readInfo(app))?.[2] === "true")
    throw new Error(`NSAllowsArbitraryLoads is true in ${infoOf(app)}.`);
}

/** The apps a build left in `output`, one for each processor it packed for. */
export function macApps(output: string): string[] {
  const apps = readdirSync(output)
    .toSorted()
    .map((name) => join(output, name, APP))
    .filter((app) => existsSync(app));
  if (apps.length === 0) throw new Error(`The build left no app in ${output}.`);
  return apps;
}
