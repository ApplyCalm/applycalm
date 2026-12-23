// A saved CV as its form opens it, and the save (PRD, Screens; DESIGN.md, The CVs page). An
// application that has its file already keeps it: only the CV itself changes.
import { cvSkills } from "@applycalm/core/cv-skills";
import { CvNotFound, listCvs, updateCv } from "@applycalm/core/cvs";
import { listEntries, type StoredEntry } from "@applycalm/core/profile";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { CvEditInput, CvToEdit } from "../shared/cvs.ts";

/** The entries with `ids` in that order, those My profile lets CVs use. */
const shownOf = (ids: readonly number[], entries: readonly StoredEntry[]) =>
  ids.flatMap((id) => entries.filter((entry) => entry.id === id && entry.useInCvs));

const savedCv = (id: string) =>
  Effect.map(listCvs, (cvs) => cvs.find((cv) => String(cv.id) === id));

/** The CV with this id and what it may show, or null when there is none. */
export const cvToEdit = (id: string) =>
  Effect.gen(function* () {
    const [cv, entries] = [yield* savedCv(id), yield* listEntries];
    if (cv === undefined) return null;
    const shown = shownOf(cv.entryIds, entries);
    const form: CvToEdit = {
      id,
      name: cv.name,
      language: cv.language,
      title: cv.title,
      summary: cv.summary,
      entries: shown.map((entry) => String(entry.id)),
      skillOrder: cv.skillOrder,
      choices: entries
        .filter((entry) => entry.useInCvs)
        .map((entry) => ({
          id: String(entry.id),
          name: entry.title,
          org: entry.org,
          skills: entry.skills,
        })),
    };
    return form;
  });

const sameOrder = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((skill, at) => skill === other[at]);

/**
 * Saves the form over the CV. Skills left in their entries' order keep no order of their own, so
 * they still follow the entries when those change. A skill the form did not show prints after the
 * order anyway, so it is not stored: with it the order could outgrow what the form can read back.
 */
export const saveCvEdit = (input: CvEditInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const saving = Effect.gen(function* () {
      const cv = yield* savedCv(input.id);
      if (cv === undefined) return yield* new CvNotFound({ id: Number(input.id) });
      const entryIds = input.entries.map(Number);
      const shown = shownOf(entryIds, yield* listEntries);
      const skills = cvSkills(input.skillOrder, shown);
      const ordered = new Set(input.skillOrder);
      return yield* updateCv(cv.id, {
        name: input.name.trim(),
        language: input.language,
        title: input.title.trim(),
        summary: input.summary.trim(),
        entryIds,
        skillOrder: sameOrder(skills, cvSkills([], shown))
          ? []
          : skills.filter((skill) => ordered.has(skill)),
        template: cv.template,
      });
    });
    yield* sql.withTransaction(saving);
  });
