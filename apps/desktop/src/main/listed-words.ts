// What an employer's public list says of a job beside its title and place, for the comparison with
// the person's profile (ARCHITECTURE §6.4). Lever and Ashby document it as part of the answer the
// scout reads. Each field may be missing or odd, which leaves the job itself as it is.
import { Option, Schema } from "effect";
import { shownIn } from "./posting-words.ts";

const Text = Schema.optionalKey(Schema.NullOr(Schema.String));

const LeverWords = Schema.Struct({
  categories: Schema.optionalKey(Schema.NullOr(Schema.Struct({ team: Text, commitment: Text }))),
  workplaceType: Text,
  salaryRange: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        currency: Schema.String,
        interval: Text,
        min: Schema.Finite,
        max: Schema.Finite,
      }),
    ),
  ),
  salaryDescriptionPlain: Text,
  lists: Schema.optionalKey(
    Schema.NullOr(Schema.Array(Schema.Struct({ text: Schema.String, content: Schema.String }))),
  ),
  descriptionPlain: Text,
});

type Salary = NonNullable<(typeof LeverWords.Type)["salaryRange"]>;

const amounts = new Intl.NumberFormat("en");
const salaryIn = ({ currency, interval, min, max }: Salary): string =>
  [currency, amounts.format(min), "to", amounts.format(max), interval?.replaceAll("-", " ") ?? ""]
    .join(" ")
    .trim();

const lines = (parts: readonly (string | null | undefined)[]): string =>
  parts.filter((part) => part !== undefined && part !== null && part.trim() !== "").join("\n");

/** The requirements stand first, as the words are cut and a description begins with the employer. */
export function leverWords(job: unknown): string {
  const told = Option.getOrUndefined(Schema.decodeUnknownOption(LeverWords)(job));
  if (told === undefined) return "";
  const { categories, workplaceType, salaryRange, salaryDescriptionPlain, lists } = told;
  return lines([
    categories?.team,
    categories?.commitment,
    workplaceType === "unspecified" ? "" : workplaceType,
    salaryRange && salaryIn(salaryRange),
    salaryDescriptionPlain,
    ...(lists ?? []).map(({ text, content }) => `${text}: ${shownIn(content)}`),
    told.descriptionPlain,
  ]);
}

const AshbyWords = Schema.Struct({
  team: Text,
  employmentType: Text,
  workplaceType: Text,
  descriptionPlain: Text,
});

/** "FullTime" as two words. */
const apart = (word: string | null | undefined) => word?.replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2");

export function ashbyWords(job: unknown): string {
  const told = Option.getOrUndefined(Schema.decodeUnknownOption(AshbyWords)(job));
  if (told === undefined) return "";
  const { team, employmentType, workplaceType, descriptionPlain } = told;
  return lines([team, apart(employmentType), apart(workplaceType), descriptionPlain]);
}
