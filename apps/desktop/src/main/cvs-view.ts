// The person's CVs as the CVs page lists them, each with the entries it shows and what it prints.
import { type CvOriginal, listOriginals } from "@applycalm/core/cv-originals";
import { listCvs, type StoredCv } from "@applycalm/core/cvs";
import {
  listEntries,
  loadProfile,
  type StoredEntry,
  type StoredProfile,
} from "@applycalm/core/profile";
import type { FontFile } from "@applycalm/resume-engine/print";
import { Effect } from "effect";
import type { i18n } from "i18next";
import type { CvRow } from "../shared/cvs.ts";
import { cvWords, printableCv } from "./cv-printable.ts";
import type { Workspace } from "./workspace.ts";

/** What the CVs page reads its CVs from, and draws each sheet with. */
export interface CvsSources {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each CV's own file. */
  readonly folder: string;
  /** The main process's messages, which hold each CV language's words. */
  readonly messages: i18n;
  /** The CV faces from the folder the build put them in. */
  readonly faces: () => Promise<FontFile[]>;
  /** Reports a file that stayed behind once its CV is gone. */
  readonly failed: (error: unknown) => void;
  /** The folder of the hidden page that draws a PDF for a phone. */
  readonly drawing: string;
}

interface Sources {
  readonly profile: StoredProfile | undefined;
  readonly entries: readonly StoredEntry[];
  readonly originals: ReadonlyMap<number, CvOriginal>;
}

function rowOf(cv: StoredCv, { profile, entries, originals }: Sources, messages: i18n): CvRow {
  const printable = printableCv(cv, profile, entries, cvWords(messages, cv.language));
  const byId = new Map(entries.map((found) => [found.id, found]));
  // printableCv has failed already for an entry the profile does not hold.
  const shown = cv.entryIds.flatMap((id) => {
    const found = byId.get(id);
    return found === undefined ? [] : [{ id: String(id), name: found.title, org: found.org }];
  });
  const own = originals.get(cv.id);
  return {
    id: String(cv.id),
    name: cv.name,
    language: cv.language,
    title: cv.title,
    lastUsedAt: cv.lastUsedAt,
    entries: shown,
    printable,
    original: own === undefined ? null : { name: own.name, hasText: own.hasText, goes: own.goes },
  };
}

/** Every CV in the order storage keeps them: the one used last first. `folder` holds their files. */
export const listCvRows = (messages: i18n, folder: string) =>
  Effect.gen(function* () {
    const [cvs, profile, entries] = [yield* listCvs, yield* loadProfile, yield* listEntries];
    const originals = yield* listOriginals(folder);
    return cvs.map((cv) => rowOf(cv, { profile, entries, originals }, messages));
  });
