// What an employer's public list says of a job beside its title and place, for the comparison with
// the person's profile (ARCHITECTURE §6.4). Lever and Ashby document it as part of the answer the
// scout reads. Each field may be missing or odd, which costs the job that field alone.
import { Option, Schema } from "effect";
import { shownIn } from "./posting-words.ts";

/** More than is kept of a job, tags and all. An employer may write a part of any length. */
const PART_MAX = 20_000;

const Fields = Schema.Record(Schema.String, Schema.Unknown);
const Salary = Schema.Struct({
  currency: Schema.String,
  interval: Schema.optionalKey(Schema.NullOr(Schema.String)),
  min: Schema.Finite,
  max: Schema.Finite,
});
const Part = Schema.Struct({ text: Schema.String, content: Schema.String });

/** The fields of `value`, or none where it holds none. */
const fieldsOf = (value: unknown): typeof Fields.Type =>
  Option.getOrElse(Schema.decodeUnknownOption(Fields)(value), () => ({}));
const textOf = (value: unknown): string =>
  typeof value === "string" ? value.slice(0, PART_MAX) : "";

const amounts = new Intl.NumberFormat("en");
function salaryOf(value: unknown): string {
  const salary = Option.getOrUndefined(Schema.decodeUnknownOption(Salary)(value));
  if (salary === undefined) return "";
  const { currency, interval, min, max } = salary;
  return [
    currency,
    amounts.format(min),
    "to",
    amounts.format(max),
    interval?.replaceAll("-", " ") ?? "",
  ]
    .join(" ")
    .trim();
}

/** What a job asks for, each part under its heading. */
const partsOf = (value: unknown): readonly string[] =>
  (Array.isArray(value) ? value : []).flatMap((each) => {
    const part = Option.getOrUndefined(Schema.decodeUnknownOption(Part)(each));
    if (part === undefined) return [];
    return [`${textOf(part.text)}: ${shownIn(textOf(part.content))}`];
  });

const lines = (parts: readonly string[]): string =>
  parts.filter((part) => part.trim() !== "").join("\n");

/** The requirements stand first, as the words are cut and a description begins with the employer. */
export function leverWords(job: unknown): string {
  const told = fieldsOf(job);
  const categories = fieldsOf(told["categories"]);
  const workplace = textOf(told["workplaceType"]);
  return lines([
    textOf(categories["team"]),
    textOf(categories["commitment"]),
    workplace === "unspecified" ? "" : workplace,
    salaryOf(told["salaryRange"]),
    textOf(told["salaryDescriptionPlain"]),
    ...partsOf(told["lists"]),
    textOf(told["descriptionPlain"]),
  ]);
}

/** "FullTime" as two words. */
const apart = (word: string) => word.replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2");

export function ashbyWords(job: unknown): string {
  const told = fieldsOf(job);
  return lines([
    textOf(told["team"]),
    apart(textOf(told["employmentType"])),
    apart(textOf(told["workplaceType"])),
    textOf(told["descriptionPlain"]),
  ]);
}
