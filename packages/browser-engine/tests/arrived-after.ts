// The page a form leads to, for the tests that read what it says. Made-up data only.
import { outcomeOf, type PageSaid } from "../src/outcome.ts";

export const page = (text: string, more: Partial<PageSaid> = {}): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
  ...more,
});
export const formOf = (pressed: string) =>
  page("Obstgasse", { fields: ["a", "b", "c"], file: true, buttons: [pressed], pressed });
const FORM = formOf("Submit application");
/** What a page that says `text` after the form was sent tells. */
export const after = (text: string) => outcomeOf(FORM, page(text));
