// What a problem report may say of an error (PRIVACY.md). An error's message, cause and fields may
// hold the person's data, so it is built from what our code and the system name, and never cleaned.
import { constants } from "node:os";
import { pathToFileURL } from "node:url";
import type { ErrorKind } from "./error-log.ts";

export interface ErrorFact {
  readonly at: string;
  readonly kind: ErrorKind;
  /** The error's class, or the sort of value that was thrown. */
  readonly name: string;
  /** The system's or Node's own code, such as ENOENT. */
  readonly code?: string;
  /** Where it was in our own files, such as "main.js:12:345". */
  readonly places: readonly string[];
}

interface Caught {
  readonly kind: ErrorKind;
  readonly at: Date;
  /** The folder of the app's own built files. Without it, no place can be named. */
  readonly app: string | undefined;
}

const MOST_PLACES = 8;
const CLASS = /^[A-Za-z_$][\w$]{0,63}$/;
// Node and libraries set some names on the error itself. Only one that reads as a class counts.
const SET_NAME = /^[A-Z][A-Za-z]{0,40}(?:Error|Exception)$/;
const NODE_CODE = /^ERR_[A-Z][A-Z0-9_]{1,60}$/;
const PLACE = /^((?:[\w-]+\/)*[\w-]+\.js:\d+:\d+)\)?$/;

function nameOf(error: Error): string {
  const { name } = error;
  return (Object.hasOwn(error, "name") ? SET_NAME : CLASS).test(name) ? name : "Error";
}

function codeOf(error: Error): string | undefined {
  const seen = new Set<unknown>();
  let next: unknown = error;
  while (next instanceof Error && !seen.has(next)) {
    seen.add(next);
    const code: unknown = "code" in next ? next.code : undefined;
    if (typeof code === "string" && (Object.hasOwn(constants.errno, code) || NODE_CODE.test(code)))
      return code;
    next = next.cause;
  }
  return undefined;
}

/** The place of one line of a stack, when it is in a file under `app`, an address ending in "/". */
function placeOf(line: string, app: string): string | undefined {
  const start = line.indexOf(app);
  if (start === -1) return undefined;
  const place = PLACE.exec(line.slice(start + app.length))?.[1];
  return place?.startsWith("node_modules/") ? undefined : place;
}

function placesOf({ stack, message }: Error, app: string | undefined): readonly string[] {
  // A message can hold lines shaped as frames, so what comes before its end is left out. One
  // changed since the throw is not found, and then no line can be trusted.
  const from = stack?.indexOf(message) ?? -1;
  if (app === undefined || stack === undefined || from === -1) return [];
  const root = pathToFileURL(`${app}/`).href;
  return stack
    .slice(from + message.length)
    .split("\n")
    .map((line) => placeOf(line, root))
    .filter((place) => place !== undefined)
    .slice(0, MOST_PLACES);
}

/** What may be told of `error`. It never throws, as the process may be failing as it runs. */
export function errorFact(error: unknown, { kind, at, app }: Caught): ErrorFact {
  const when = { at: at.toISOString(), kind };
  try {
    if (!(error instanceof Error)) return { ...when, name: typeof error, places: [] };
    const code = codeOf(error);
    return {
      ...when,
      name: nameOf(error),
      ...(code === undefined ? {} : { code }),
      places: placesOf(error, app),
    };
  } catch {
    // One that throws as it is read, from its fields or its prototype, says only that it was one.
    return { ...when, name: "Error", places: [] };
  }
}
