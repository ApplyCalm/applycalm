// What the person changes on a form of My profile and has not saved. It keeps what they read, so a
// save names that, and a change made on the computer meanwhile is shown before it is replaced.
import type { Fields, FormBase } from "./forms.ts";

export interface FormDraft {
  /** What the computer had as the person read it. */
  readonly base: FormBase;
  readonly fields: Fields;
  /** What the computer has of each fact that the person and someone there both changed. That of a job's
   * end stands under `current`, and is "on" or a year. */
  readonly theirs: Partial<Fields>;
  /** The computer turned a press away, as it has another version, and the person's own words still
   * differ from that. */
  readonly clashed: boolean;
  /** How often that happened, so the page moves to the first such field each time. */
  readonly clashes: number;
}

export const draftOf = (base: FormBase): FormDraft => ({
  base,
  fields: base.fields,
  theirs: {},
  clashed: false,
  clashes: 0,
});

export const typing = (draft: FormDraft, change: Fields): FormDraft => ({
  ...draft,
  fields: { ...draft.fields, ...change },
});

/** The names of what a form says, one for each fact. The end of a job is one fact in two fields: the
 * switch says that the person still works there, and its last year counts while that is off. */
const factsOf = (fields: Fields): readonly string[] =>
  Object.keys(fields).filter((name) => name !== "to" || !("current" in fields));

/** What `fields` say of the fact `name`: of a job's end "on" while it goes on, or else its year. */
const says = (fields: Fields, name: string): string =>
  (name === "current" && fields["current"] !== "on" ? fields["to"] : fields[name]) ?? "";

export const isChanged = ({ base, fields }: Pick<FormDraft, "base" | "fields">): boolean =>
  factsOf(fields).some((name) => says(fields, name) !== says(base.fields, name));

/** The draft over what is there `now`, so that the next save names what the person then sees. What they
 * did not change is the computer's. */
export function onto(draft: FormDraft, now: FormBase): FormDraft {
  const { base, fields, theirs } = draft;
  const next: Record<string, string> = { ...now.fields };
  const both: Record<string, string> = {};
  for (const name of factsOf(fields)) {
    const typed = says(fields, name);
    const [before, there] = [says(base.fields, name), says(now.fields, name)];
    if (typed === before) continue;
    next[name] = fields[name] ?? "";
    if (name === "current") next["to"] = fields["to"] ?? "";
    if (there !== typed && (there !== before || theirs[name] !== undefined)) both[name] = there;
  }
  const clashed = isChanged({ base: now, fields: next });
  const clashes = draft.clashes + (clashed ? 1 : 0);
  return { base: now, fields: next, theirs: both, clashed, clashes };
}
