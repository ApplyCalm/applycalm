// A CV as the print template takes it, which the page sends for its sheet's picture, and the
// picture the main process answers with (ARCHITECTURE §7, step 4).
import { Schema } from "effect";

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Lines = (max: number, each: number) =>
  Schema.Array(Text(each)).check(Schema.isMaxLength(max));

// A job prints its own lines and those of every entry under it, so its bounds hold a whole import.
const PrintableEntrySchema = Schema.Struct({
  title: Text(500),
  org: Text(500),
  dates: Text(100),
  bullets: Lines(1000, 2000),
});

/**
 * A CV as the main process lists it and the page sends it back to be drawn: bounded, so one call
 * cannot hold the main process up, with room for any CV an import can save.
 */
export const PrintableCvSchema = Schema.Struct({
  language: Text(35),
  direction: Schema.Literals(["ltr", "rtl"]),
  name: Text(500),
  title: Text(500),
  contact: Lines(50, 500),
  summary: Text(10_000),
  skillsHeading: Text(100),
  skills: Lines(1000, 200),
  sections: Schema.Array(
    Schema.Struct({
      heading: Text(100),
      entries: Schema.Array(PrintableEntrySchema).check(Schema.isMaxLength(500)),
    }),
  ).check(Schema.isMaxLength(10)),
});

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
