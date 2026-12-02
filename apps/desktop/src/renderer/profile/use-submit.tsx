// What the three profile forms share: reading on Submit, naming problems, and a save that failed.
import { Check } from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { count, year } from "../format.ts";
import { ENTRY_TEXT_MAX } from "../../shared/profile.ts";
import { useLanguage } from "../i18n.ts";
import { Button } from "@applycalm/ui";
import { type Fields, fieldsOf, type Problem, type Read } from "./form-values.ts";

/** Saves what the form read. Undefined on a preview page, which saves nothing. */
export type Save<I> = ((input: I) => Promise<void>) | undefined;

export interface Submit<K extends string> {
  readonly problems: Partial<Record<K, Problem>>;
  readonly failed: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function useSubmit<I, K extends string>(
  read: (get: Fields) => Read<I, K>,
  save: Save<I>,
): Submit<K> {
  const [problems, setProblems] = useState<Partial<Record<K, Problem>>>({});
  const [failed, setFailed] = useState(false);
  // A second Submit while the first still saves would add a new job or entry twice.
  const saving = useRef(false);
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (saving.current) return;
    const result = read(fieldsOf(event.currentTarget));
    if ("problems" in result) {
      setProblems(result.problems);
      return;
    }
    setProblems({});
    setFailed(false);
    if (save === undefined) return;
    saving.current = true;
    save(result.input)
      .catch((error: unknown) => {
        // The person sees that nothing was saved. The cause goes to the developer console.
        console.error(error);
        setFailed(true);
      })
      .finally(() => {
        saving.current = false;
      });
  }
  return { problems, failed, onSubmit };
}

/** Each problem in the person's language, or undefined for a field with none. */
export function useProblemText(): (problem: Problem | undefined) => string | undefined {
  const { t } = useTranslation();
  const language = useLanguage();
  return (problem) => {
    if (problem === "required") return t("form.required");
    if (problem === "year") return t("form.year", { example: year(2022, language) });
    if (problem === "toMissing") return t("job.toMissing");
    if (problem === "toBeforeFrom") return t("job.toBeforeFrom");
    // Only an entry's text has a length the person can reach.
    if (problem === "tooLong") return t("form.tooLong", { max: count(ENTRY_TEXT_MAX, language) });
    return undefined;
  };
}

interface SaveRowProps {
  readonly label: string;
  readonly failed: boolean;
  /** The Remove of a form that edits a row, at the row's other end. */
  readonly remove?: ReactNode;
}

/** The form's Save, under its last field, with the failure above it when a save failed. */
export function SaveRow({ label, failed, remove }: SaveRowProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="flex flex-col items-start gap-2">
        {failed ? (
          <p role="alert" className="text-small text-danger">
            {t("profile.saveFailed")}
          </p>
        ) : null}
        {/* Save stands by the fields it saves, not in the header (DESIGN.md, What generic looks like). */}
        <Button type="submit" kind="main" icon={Check}>
          {label}
        </Button>
      </div>
      {remove}
    </div>
  );
}
