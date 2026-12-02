// A CV as the print template takes it, which the page sends for its sheet's picture, and the
// picture the main process answers with (ARCHITECTURE §7, step 4).
import { Schema } from "effect";

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Lines = (max: number, each: number) =>
  Schema.Array(Text(each)).check(Schema.isMaxLength(max));

const PrintableEntrySchema = Schema.Struct({
  title: Text(200),
  org: Text(200),
  dates: Text(100),
  bullets: Lines(60, 1000),
});

/** What the page may ask the main process to draw: bounded, so one call cannot hold it up. */
export const PrintableCvSchema = Schema.Struct({
  language: Text(35),
  direction: Schema.Literals(["ltr", "rtl"]),
  name: Text(200),
  title: Text(200),
  contact: Lines(20, 300),
  summary: Text(3000),
  skillsHeading: Text(100),
  skills: Lines(100, 100),
  sections: Schema.Array(
    Schema.Struct({
      heading: Text(100),
      entries: Schema.Array(PrintableEntrySchema).check(Schema.isMaxLength(200)),
    }),
  ).check(Schema.isMaxLength(20)),
});

/** A PNG picture of the printed page, as a data address the page's policy lets an image load. */
const SheetPictureSchema = Schema.String.check(
  Schema.isPattern(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
);

export const parseSheetPicture = Schema.decodeUnknownSync(SheetPictureSchema);
