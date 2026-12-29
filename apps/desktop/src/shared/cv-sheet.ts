// A CV as the print template takes it, which the page sends for its sheet's picture, and the
// picture the main process answers with (ARCHITECTURE §7, step 4).
import { CV_TEMPLATES, type CvTemplate, templateOf } from "@applycalm/resume-engine/templates";
import { Effect, Schema, SchemaTransformation } from "effect";
import { ENTRY_TEXT_MAX } from "@applycalm/core/profile-inputs";

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Lines = (max: number, each: number) =>
  Schema.Array(Text(each)).check(Schema.isMaxLength(max));

/**
 * How many entries an import holds. An agent gives up to 500, and the new lines of each job My
 * profile holds become an entry of their own (cv-given.ts).
 */
export const IMPORT_ENTRIES_MAX = 1000;
/** The same of a CV, which a page and then the person's answers can both fill. */
export const CV_ENTRIES_MAX = 2 * IMPORT_ENTRIES_MAX;
/** How many skills a CV prints and orders, as each entry holds up to 50 (core/profile-inputs.ts). */
export const CV_SKILLS_MAX = 50 * CV_ENTRIES_MAX;

// A job prints its own lines and those of every entry under it. The CVs page reads no CV at all
// when one is over a bound, so these hold the longest line and the most lines the forms save.
const PrintableEntrySchema = Schema.Struct({
  title: Text(500),
  org: Text(500),
  dates: Text(100),
  bullets: Lines(100_000, ENTRY_TEXT_MAX),
});

/** The template's name. A resume.json from before templates has none, and prints as Classic. */
const TemplateSchema = Text(100).pipe(
  Schema.decodeTo(
    Schema.Literals(CV_TEMPLATES),
    SchemaTransformation.transform<CvTemplate, string>({
      decode: templateOf,
      encode: (template) => template,
    }),
  ),
  Schema.withDecodingDefaultKey(Effect.succeed("")),
);

/**
 * A CV as the main process lists it and the page sends it back to be drawn: bounded, so one call
 * cannot hold the main process up, with room for any CV an import or the profile's forms can save.
 */
export const PrintableCvSchema = Schema.Struct({
  template: TemplateSchema,
  language: Text(35),
  direction: Schema.Literals(["ltr", "rtl"]),
  name: Text(500),
  title: Text(500),
  // An import adds up to 200 links to those My profile holds.
  contact: Lines(1000, 500),
  summary: Text(10_000),
  skillsHeading: Text(100),
  skills: Lines(CV_SKILLS_MAX, 200),
  sections: Schema.Array(
    Schema.Struct({
      heading: Text(100),
      entries: Schema.Array(PrintableEntrySchema).check(Schema.isMaxLength(CV_ENTRIES_MAX)),
    }),
  ).check(Schema.isMaxLength(10)),
});

/**
 * How many of the picture's pixels stand for one of the page's: the preview's, and two smaller for
 * a template's card. Chromium draws each line at least a pixel thick at every one of them.
 */
const SheetScaleSchema = Schema.Literals([2, 1, 0.5]);
export type SheetScale = typeof SheetScaleSchema.Type;

/** What the page sends to have a CV drawn. */
export const SheetInputSchema = Schema.Struct({ cv: PrintableCvSchema, scale: SheetScaleSchema });
export type SheetInput = typeof SheetInputSchema.Type;

/** A PNG picture of the printed page, as a data address the page's policy lets an image load. */
const SheetPictureSchema = Schema.String.check(
  Schema.isPattern(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
);

export const parseSheetPicture = Schema.decodeUnknownSync(SheetPictureSchema);
export const parsePrintableCv = Schema.decodeUnknownSync(PrintableCvSchema);

/** The largest saved PDF the page is sent, 10 MiB: a printed CV of text is far smaller. */
export const SAVED_PDF_BYTES_MAX = 10 * 1024 * 1024;

/** An application's saved resume.pdf, as the main process sends it to the page's viewer. */
export const parseSavedPdf = Schema.decodeUnknownSync(
  Schema.Uint8Array.check(Schema.makeFilter((bytes) => bytes.byteLength <= SAVED_PDF_BYTES_MAX)),
);
