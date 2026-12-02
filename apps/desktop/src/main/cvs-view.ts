// The person's CVs as the CVs page lists them, each with the entries it shows and what it prints.
import { listCvs, type StoredCv } from "@applycalm/core/cvs";
import {
  listEntries,
  loadProfile,
  type StoredEntry,
  type StoredProfile,
} from "@applycalm/core/profile";
import { Effect } from "effect";
import type { i18n } from "i18next";
import type { CvRow } from "../shared/cvs.ts";
import { cvWords, printableCv } from "./cv-printable.ts";

function rowOf(
  cv: StoredCv,
  profile: StoredProfile | undefined,
  entries: readonly StoredEntry[],
  messages: i18n,
): CvRow {
  const printable = printableCv(cv, profile, entries, cvWords(messages, cv.language));
  const byId = new Map(entries.map((found) => [found.id, found]));
  // printableCv has failed already for an entry the profile does not hold.
  const shown = cv.entryIds.flatMap((id) => {
    const found = byId.get(id);
    return found === undefined ? [] : [{ id: String(id), name: found.title, org: found.org }];
  });
  return {
    id: String(cv.id),
    name: cv.name,
    language: cv.language,
    title: cv.title,
    lastUsedAt: cv.lastUsedAt,
    entries: shown,
    printable,
  };
}

/** Every CV in the order storage keeps them: the one used last first. */
export const listCvRows = (messages: i18n) =>
  Effect.gen(function* () {
    const [cvs, profile, entries] = [yield* listCvs, yield* loadProfile, yield* listEntries];
    return cvs.map((cv) => rowOf(cv, profile, entries, messages));
  });
