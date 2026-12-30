// The version a restart meant to install, on the disk until the next start, which tells the person
// when another one runs than they asked for (ARCHITECTURE §9).
import { readFile, rm } from "node:fs/promises";
import { writePrivateFile } from "@applycalm/core/private-file";
import { isVersion } from "../shared/app-update.ts";
import { isMissing } from "./file-errors.ts";

export interface UpdateNote {
  readonly keep: (version: string) => Promise<void>;
  /** The version the last run meant to install, told once. */
  readonly take: () => Promise<string | undefined>;
}

export const updateNote = (file: string): UpdateNote => ({
  keep: (version) => writePrivateFile(file, version, { flush: true }),
  take: async () => {
    try {
      const version = await readFile(file, "utf8");
      await rm(file);
      // A crash can cut the file short, and then nothing says what was meant.
      return isVersion(version) ? version : undefined;
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  },
});
