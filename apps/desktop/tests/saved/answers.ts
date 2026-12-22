// What the made-up person of the scoring run answers, and the options a form offers, as the form's
// own public questions give them. Every fact here is invented (AGENTS.md, rule 8).
import { Schema } from "effect";

const Option = Schema.Struct({ label: Schema.String });
const Field = Schema.Struct({ type: Schema.String, values: Schema.optional(Schema.Array(Option)) });
const Question = Schema.Struct({ label: Schema.String, fields: Schema.Array(Field) });
const Asked = Schema.Struct({ label: Schema.String, answer_options: Schema.Array(Option) });
const JobQuestions = Schema.Struct({
  questions: Schema.Array(Question),
  compliance: Schema.optional(
    Schema.NullOr(Schema.Array(Schema.Struct({ questions: Schema.Array(Question) }))),
  ),
  demographic_questions: Schema.optional(
    Schema.NullOr(Schema.Struct({ questions: Schema.Array(Asked) })),
  ),
});
export const parseQuestions = Schema.decodeUnknownSync(Schema.fromJsonString(JobQuestions));

/** A label with its spaces run together and no mark that only says it is required. */
export const plain = (label: string) =>
  label
    .replace(/\s+/g, " ")
    .replace(/\s*\*$/, "")
    .trim();

/** Each question that offers a list, by its label, with the list's options. */
export function optionsOf(job: typeof JobQuestions.Type): ReadonlyMap<string, readonly string[]> {
  const asked = [...job.questions, ...(job.compliance ?? []).flatMap(({ questions }) => questions)];
  const lists = asked.flatMap(({ label, fields }) =>
    fields.map(({ values }) => [plain(label), (values ?? []).map((one) => one.label)] as const),
  );
  const personal = (job.demographic_questions?.questions ?? []).map(
    ({ label, answer_options }) => [plain(label), answer_options.map((one) => one.label)] as const,
  );
  return new Map([...lists, ...personal].filter(([, options]) => options.length > 0));
}

const TEXTS: readonly (readonly [RegExp, string])[] = [
  [/graduation date|when can you start/i, "06/01/2027"],
  [/^(legal )?first name/i, "Rana"],
  [/^preferred/i, "Rana"],
  [/^((full|legal) )?name$|^full name/i, "Rana Haddad"],
  [/^current location/i, "Dublin, Ireland"],
  [/^(legal )?last name/i, "Haddad"],
  [/e-?mail/i, "rana.haddad@example.com"],
  [/phone/i, "0851234567"],
  [/linkedin/i, "https://www.linkedin.com/in/rana-haddad-example"],
  [/website|github|portfolio/i, "https://rana-haddad.example"],
  [/salary|compensation/i, "4000"],
  [/employer|company/i, "Orchard Lane"],
  [/title/i, "Support engineer"],
  [/start date year/i, "2021"],
  [/end date year/i, "2024"],
];

/** What the made-up person picks from the lists that no public question gives the options of. */
const PICKS: readonly (readonly [RegExp, string])[] = [
  [/^location/i, "Dublin, Ireland"],
  [/^country$/i, "Ireland +353"],
  [/^start date month/i, "June"],
  [/^end date month/i, "August"],
  [/^school/i, "Trinity College Dublin"],
  [/university/i, "University College Dublin - UCD"],
  [/^degree/i, "Bachelor's Degree"],
  [/^discipline/i, "Computer Science"],
];

export const pickFor = (label: string): string | undefined =>
  PICKS.find(([asks]) => asks.test(label))?.[1];

/** Whether a field that was asked for `asked` holds it, with the marks the page itself adds. */
export function holds(label: string, asked: string, shows: string): boolean {
  if (/^phone/i.test(label)) return shows.replace(/\D/g, "").endsWith(asked.replace(/^0/, ""));
  return shows === (/^country$/i.test(label) ? "+353" : asked);
}

export const textFor = (label: string): string =>
  TEXTS.find(([asks]) => asks.test(label))?.[1] ??
  "I answered support questions at Orchard Lane from 2021 and wrote its fault reports.";

const PREFERRED = [
  /^ireland/i,
  /not (wish|want) to|prefer not|decline/i,
  /^(\d\. )?yes$/i,
  /^linkedin/i,
];

/** The option the made-up person takes of a list. */
export const optionFor = (options: readonly string[]): string | undefined =>
  PREFERRED.flatMap((likes) => options.find((one) => likes.test(one.trim())) ?? [])[0] ??
  options[0];
