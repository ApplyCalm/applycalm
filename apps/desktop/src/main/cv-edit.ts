// A saved CV as its form opens it, and the save (PRD, Screens; DESIGN.md, The CVs page). An
// application that has its file already keeps it: only the CV itself changes.
import { cvSeen } from "@applycalm/core/cv-seen";
import { cvSkills } from "@applycalm/core/cv-skills";
import { CvNotFound, listCvs, updateCv } from "@applycalm/core/cvs";
import { languageAsCode } from "@applycalm/core/languages";
import { listEntries, loadProfile, type StoredEntry } from "@applycalm/core/profile";
import { templateOf } from "@applycalm/resume-engine/templates";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { i18n } from "i18next";
import type { CvEditInput, CvTemplateInput, CvToEdit } from "../shared/cvs.ts";
import { cvWords, printableCv } from "./cv-printable.ts";

/** The entries with `ids` in that order, those My profile lets CVs use. */
const shownOf = (ids: readonly number[], entries: readonly StoredEntry[]) =>
  ids.flatMap((id) => entries.filter((entry) => entry.id === id && entry.useInCvs));

const savedCv = (id: string) =>
  Effect.map(listCvs, (cvs) => cvs.find((cv) => String(cv.id) === id));

const readToEdit = (id: string, messages: i18n) =>
  Effect.gen(function* () {
    const [cv, entries] = [yield* savedCv(id), yield* listEntries];
    if (cv === undefined) return null;
    const profile = yield* loadProfile;
    const shown = shownOf(cv.entryIds, entries);
    const form: CvToEdit = {
      id,
      name: cv.name,
      language: languageAsCode(cv.language),
      title: cv.title,
      summary: cv.summary,
      entries: shown.map((entry) => String(entry.id)),
      skillOrder: cv.skillOrder,
      template: templateOf(cv.template),
      printable: printableCv(cv, profile, entries, cvWords(messages, cv.language)),
      choices: entries
        .filter((entry) => entry.useInCvs)
        .map((entry) => ({
          id: String(entry.id),
          name: entry.title,
          org: entry.org,
          skills: entry.skills,
        })),
      mark: yield* cvSeen(cv.id),
    };
    return form;
  });

/**
 * The CV with this id and what it may show, or null when there is none. All of it is read at one
 * moment, so the mark is of the very words the form opens with.
 */
export const cvToEdit = (id: string, messages: i18n) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql
      .withTransaction(readToEdit(id, messages))
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
  });

const sameOrder = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((skill, at) => skill === other[at]);

/**
 * Saves the form over the CV it was opened on, and nothing over another one. Skills left in their entries' order keep no order of their own, so
 * they still follow the entries when those change. A skill the form did not show prints after the
 * order anyway, so it is not stored: with it the order could outgrow what the form can read back.
 */
export const saveCvEdit = (input: CvEditInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const saving = Effect.gen(function* () {
      const cv = yield* savedCv(input.id);
      if (cv === undefined) return yield* new CvNotFound({ id: Number(input.id) });
      if ((yield* cvSeen(cv.id)) !== input.mark) return "changedSince" as const;
      const entryIds = input.entries.map(Number);
      const shown = shownOf(entryIds, yield* listEntries);
      const skills = cvSkills(input.skillOrder, shown);
      const ordered = new Set(input.skillOrder);
      yield* updateCv(cv.id, {
        name: input.name.trim(),
        // The mark that sends the person's own file is made of the word, so only their pick changes it.
        language: input.language === languageAsCode(cv.language) ? cv.language : input.language,
        title: input.title.trim(),
        summary: input.summary.trim(),
        entryIds,
        skillOrder: sameOrder(skills, cvSkills([], shown))
          ? []
          : skills.filter((skill) => ordered.has(skill)),
        template: input.template,
      });
      return "done" as const;
    });
    return yield* sql.withTransaction(saving);
  });

/** As `saveCvEdit`, for the form on the computer's page, which says that the CV was removed. */
export const saveCvForm = (input: CvEditInput) =>
  saveCvEdit(input).pipe(Effect.catchTag("CvNotFound", () => Effect.succeed("gone" as const)));

/** Saves the template the person chose for a CV on its page, and changes nothing else of it. */
export const saveCvTemplate = ({ id, template }: CvTemplateInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const saving = Effect.gen(function* () {
      const cv = yield* savedCv(id);
      if (cv === undefined) return yield* new CvNotFound({ id: Number(id) });
      const { id: row, lastUsedAt: _used, updatedAt: _updated, ...rest } = cv;
      return yield* updateCv(row, { ...rest, template });
    });
    yield* sql.withTransaction(saving);
  });
