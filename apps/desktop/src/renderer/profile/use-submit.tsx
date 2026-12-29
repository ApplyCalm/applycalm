// What the three profile forms share: reading on Submit, naming problems, and a save that failed.
import { LINE_MAX, LINES_MAX } from "@applycalm/core/preferences";
import { Check } from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { count, year } from "../format.ts";
import { ENTRY_TEXT_MAX } from "@applycalm/core/profile-inputs";
import { useLocale } from "../i18n.ts";
import { Button } from "@applycalm/ui";
import type { Fields, Problem, Read } from "@applycalm/core/profile-forms";
import { fieldsOf } from "./form-values.ts";
import { saveGate, type Saved } from "./save-gate.ts";

/** Saves what the form read. Undefined on a preview page, which saves nothing. */
export type Save<I> = ((input: I) => Promise<Saved>) | undefined;

export interface Submit<I, K extends string> {
  readonly problems: Partial<Record<K, Problem>>;
  readonly failed: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** Reads `form` in another way for the one press it answers, and saves that. */
  readonly saveAs: (form: HTMLFormElement, read: (get: Fields) => Read<I, K>) => void;
  /** Saves what a form held back to ask about. */
  readonly send: (input: I) => void;
}

/** The form a person saved, and where in it they were. */
interface Pressed {
  readonly form: HTMLFormElement;
  readonly at: Element | null;
}

/**
 * Holds the fields of the form still while its save runs, as words typed by then would go with the
 * form once it is kept. Its header and Skip stay. Gives what lets it go on, where the person was.
 */
function heldStill({ form, at }: Pressed): () => void {
  const fields = [...form.querySelectorAll<HTMLElement>("[data-held]")];
  for (const held of fields) held.inert = true;
  return () => {
    for (const held of fields) held.inert = false;
    // What the save answered may have taken the focus, or the control they pressed away.
    if (document.activeElement !== document.body) return;
    const back = at?.isConnected === true ? at : form.querySelector("[type=submit]");
    if (back instanceof HTMLElement) back.focus();
  };
}

/** `holds` answers true for a save the form asks the person about first, and then sends itself. */
export function useSubmit<I, K extends string>(
  read: (get: Fields) => Read<I, K>,
  save: Save<I>,
  holds?: (input: I) => boolean,
): Submit<I, K> {
  const [problems, setProblems] = useState<Partial<Record<K, Problem>>>({});
  const [failed, setFailed] = useState(false);
  const [gate] = useState(saveGate);
  const pressed = useRef<Pressed>(null);
  function send(input: I): void {
    setFailed(false);
    if (save === undefined || !gate.open()) return;
    const goesOn = pressed.current === null ? undefined : heldStill(pressed.current);
    gate
      .run(() => save(input))
      .catch((error: unknown) => {
        // The person sees that nothing was saved. The cause goes to the developer console.
        console.error(error);
        setFailed(true);
      })
      .finally(() => {
        if (gate.open()) goesOn?.();
      });
  }
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    saveAs(event.currentTarget, read);
  }
  function saveAs(form: HTMLFormElement, reads: typeof read): void {
    if (!gate.open()) return;
    pressed.current = { form, at: document.activeElement };
    const result = reads(fieldsOf(form));
    if ("problems" in result) {
      setProblems(result.problems);
      return;
    }
    setProblems({});
    if (holds?.(result.input) === true) return;
    send(result.input);
  }
  return { problems, failed, onSubmit, saveAs, send };
}

/**
 * Each problem in the person's language, or undefined for a field with none. A text past `max`
 * characters is too long.
 */
export function useProblemText(
  max = ENTRY_TEXT_MAX,
): (problem: Problem | undefined, field?: "skills") => string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  const limits = { lines: count(LINES_MAX, locale), max: count(LINE_MAX, locale) };
  return (problem, field) => {
    if (problem === "required") return t("form.required");
    if (problem === "year") return t("form.year", { example: year(2022, locale) });
    if (problem === "toMissing") return t("job.toMissing");
    if (problem === "toBeforeFrom") return t("job.toBeforeFrom");
    if (problem === "amount") return t("preferences.amount", { example: count(45_000, locale) });
    if (problem === "tooLow") return t("preferences.tooLow");
    if (problem === "currency") return t("preferences.currencyMissing");
    if (problem === "line") return t("form.tooLong", limits);
    if (problem === "lines")
      return field === "skills" ? t("form.skills", limits) : t("preferences.lines", limits);
    // Only the text of an entry or of a job's own work has a length the person can reach.
    if (problem === "tooLong") return t("form.tooLong", { max: count(max, locale) });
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
