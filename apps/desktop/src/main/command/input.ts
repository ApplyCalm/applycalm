// The words another program or a file gives the command line tool on standard input.
import { readSync } from "node:fs";
import type { WrongText } from "./words.ts";

/** Room for the longest message in any script, and blank lines around it. */
export const INPUT_BYTES = 64 * 1024;

/** Reads what comes next into `into` from its byte `at`, and gives how many bytes that were. */
type Reads = (into: Buffer, at: number) => number;

const standardInput: Reads = (into, at) => readSync(0, into, at, into.length - at, null);

/** The text `reads` gives until its end, or why it is none. A pipe may give a byte at a time. */
export function readInput(
  reads: Reads = standardInput,
): { readonly text: string } | { readonly wrong: WrongText } {
  const bytes = Buffer.alloc(INPUT_BYTES + 1);
  let length = 0;
  for (let read = -1; read !== 0 && length < bytes.length; length += read)
    read = reads(bytes, length);
  if (length > INPUT_BYTES) return { wrong: "tooLong" };
  const given = bytes.subarray(0, length);
  const text = given.toString("utf8");
  return Buffer.from(text, "utf8").equals(given) ? { text } : { wrong: "notPlain" };
}
