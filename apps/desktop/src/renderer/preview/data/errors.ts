// The errors nothing caught that the preview draws above its pages (ARCHITECTURE §9).
import type { ErrorsSeen } from "../../../shared/errors.ts";
import { at } from "./time.ts";

const FILE = "/Users/maya/Library/Application Support/ApplyCalm/logs/errors.log";

/** By the first part of a preview address: one error, several, and one the log lost. */
export const ERRORS: Readonly<Record<string, ErrorsSeen>> = {
  error: {
    count: 1,
    first: at(11, 14).toISOString(),
    last: at(11, 14).toISOString(),
    file: FILE,
    written: true,
  },
  errors: {
    count: 37,
    first: at(10, 52).toISOString(),
    last: at(11, 18).toISOString(),
    file: FILE,
    written: true,
  },
  "error-lost": {
    count: 1,
    first: at(11, 14).toISOString(),
    last: at(11, 14).toISOString(),
    file: FILE,
    written: false,
  },
};
