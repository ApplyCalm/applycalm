// The page a form leads to, for the tests that read what it says. Made-up data only.
import { outcomeOf, type PageSaid } from "../src/outcome.ts";

const page = (text: string): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
});
const FORM: PageSaid = {
  ...page("Obstgasse"),
  fields: ["a", "b", "c"],
  file: true,
  buttons: ["Submit application"],
  pressed: "Submit application",
};
/** What a page that says `text` after the form was sent tells. */
export const after = (text: string) => outcomeOf(FORM, page(text));
