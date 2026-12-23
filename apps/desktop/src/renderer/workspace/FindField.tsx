// The field of a find bar, as T3 Code's FindBar.tsx, which the activity's bar and the browser
// page's bar share: the phrase, the match in hand of how many, a step each way and Close.
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, IconButton } from "@applycalm/ui";
import { LONGEST_PHRASE } from "../../shared/browser.ts";
import type { Found } from "./find-marks.ts";
import { year } from "../format.ts";
import { useLocale } from "../i18n.ts";

export const NONE: Found = { at: 0, of: 0, asked: "nothing" };
// A phrase's outcome is said once the person has stopped typing this long, and not per letter.
const SETTLE_MS = 400;

/** What a screen reader hears of find: an outcome, or nothing while a phrase is being typed. */
interface Said {
  readonly found: Found | undefined;
  /** Counts what was said, so an outcome equal to the last one is said anew. */
  readonly turn: number;
}

/** What find found last, and what is said of it. */
export interface Outcome {
  readonly found: Found;
  readonly said: Said;
}

/**
 * Keeps what find found last, and what is said of it: a step's outcome at once, and a phrase's
 * once the typing has settled, with the count there is by then.
 */
export function useOutcome(): readonly [Outcome, (next: Found) => void] {
  const [found, setFound] = useState(NONE);
  const [said, setSaid] = useState<Said>({ found: undefined, turn: 0 });
  const last = useRef(NONE);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const keep = useCallback((next: Found) => {
    const say = (): void => setSaid(({ turn }) => ({ found: last.current, turn: turn + 1 }));
    last.current = next;
    setFound(next);
    if (next.asked === "nothing") return;
    clearTimeout(settle.current);
    if (next.asked === "step") return say();
    setSaid(({ turn }) => ({ found: undefined, turn }));
    settle.current = setTimeout(say, SETTLE_MS);
  }, []);
  return [{ found, said }, keep];
}

interface StepsProps {
  /** Whether the field holds a phrase. */
  readonly has: boolean;
  readonly waits: boolean;
  readonly outcome: Outcome;
  readonly onStep: (by: 1 | -1) => void;
  readonly onClose: () => void;
}

/** The match in hand of how many, a step each way and Close, over the end of the field. */
function Steps({ has, waits, outcome: { found, said }, onStep, onClose }: StepsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const counts = has && !waits;
  const still = found.of === 0 || waits;
  const place = ({ at, of }: Found) => ({ at: year(at, locale), of: year(of, locale) });
  const heard = ({ found: outcome }: Said) => {
    if (!counts || outcome === undefined) return "";
    return outcome.of === 0 ? t("find.saidNone") : t("find.said", place(outcome));
  };
  return (
    <div className="absolute end-1 flex items-center gap-1">
      <span aria-live="polite" className="sr-only">
        {/* A new element each time, so a screen reader says a count equal to the last one. */}
        <span key={said.turn}>{heard(said)}</span>
      </span>
      <bdi
        aria-hidden="true"
        data-part="find-count"
        className={`min-w-10 shrink-0 text-center text-small tabular-nums ${counts && found.of === 0 ? "text-danger" : "text-ink-muted"}`}
      >
        {counts ? t("find.count", place(found)) : ""}
      </bdi>
      <IconButton
        icon={ChevronUp}
        name={t("find.previous")}
        disabled={still}
        onClick={() => onStep(-1)}
      />
      <IconButton
        icon={ChevronDown}
        name={t("find.next")}
        disabled={still}
        onClick={() => onStep(1)}
      />
      <IconButton icon={X} name={t("find.close")} onClick={onClose} />
    </div>
  );
}

interface FindFieldProps {
  /** The bar's name, which says where it looks. */
  readonly label: string;
  /** Counts the asks for the bar. Each one gives the field the keys and selects its phrase. */
  readonly asked: number;
  readonly outcome: Outcome;
  /** Whether new words have no outcome yet, so the last one's count is not theirs. */
  readonly waits?: boolean;
  readonly onQuery: (query: string) => void;
  readonly onStep: (by: 1 | -1) => void;
  readonly onClose: () => void;
  readonly fieldClass: string;
}

/**
 * The phrase takes its direction from its own words, and the room kept for the count and the
 * buttons stays at the page's end.
 */
export function FindField(props: FindFieldProps) {
  const { label, asked, outcome, waits = false, fieldClass, ...on } = props;
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (asked === 0) return;
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [asked]);
  // Enter goes to the next match and with Shift to the one before. An input method keeps its own.
  const step = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    on.onStep(event.shiftKey ? -1 : 1);
  };
  return (
    <>
      <input
        ref={field}
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={label}
        maxLength={LONGEST_PHRASE}
        spellCheck={false}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          on.onQuery(event.currentTarget.value);
        }}
        onKeyDown={step}
        className={`w-full rounded-control border border-line-strong ps-3 pe-48 text-body [unicode-bidi:plaintext] placeholder:text-ink-muted ${fieldClass} ${FOCUS}`}
      />
      <Steps
        has={query.trim() !== ""}
        waits={waits}
        outcome={outcome}
        onStep={on.onStep}
        onClose={on.onClose}
      />
    </>
  );
}
