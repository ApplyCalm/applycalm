import { FOCUS, Icon } from "@applycalm/ui";
import { Check } from "lucide-react";

interface QuestionOptionsProps {
  /** The id of the question's words, which name the group. */
  readonly labelledBy: string;
  readonly options: readonly string[];
  /** What an option means, by the option, shown under it. */
  readonly details?: ReadonlyMap<string, string>;
  /**
   * The option the agent drafted or the person's kept answer names, if any. A list says that the
   * person can pick several, and which they did.
   */
  readonly chosen: string | readonly string[];
  readonly disabled: boolean;
  readonly onPick: (option: string) => void;
}

/** The sign before an option: a round one where a pick takes the place of the last, else a box. */
function Sign({ picked, several }: { readonly picked: boolean; readonly several: boolean }) {
  const look = picked ? "border-action bg-action text-on-action" : "border-line-strong bg-surface";
  const mark = several ? (
    <Icon icon={Check} />
  ) : (
    <span className="size-1.5 rounded-full bg-on-action" />
  );
  return (
    <span className="flex h-[1lh] shrink-0 items-center">
      <span
        aria-hidden="true"
        className={`grid size-4 place-items-center border ${several ? "rounded-chip" : "rounded-full"} ${look}`}
      >
        {picked ? mark : null}
      </span>
    </span>
  );
}

/**
 * The form's own options for a question, a row each, built as T3 Code's question panel is
 * (ComposerPendingUserInputPanel.tsx): a press picks the option and sends it.
 */
export function QuestionOptions(props: QuestionOptionsProps) {
  const { labelledBy, options, details, chosen, disabled, onPick } = props;
  const several = typeof chosen !== "string";
  const picked = (option: string) => (several ? chosen.includes(option) : option === chosen);
  return (
    <div role="group" aria-labelledby={labelledBy} className="-mx-2 flex flex-col">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-choice
          aria-pressed={picked(option)}
          disabled={disabled}
          onClick={() => onPick(option)}
          className={`flex w-full items-start gap-2 rounded-control px-2 py-1.5 text-start text-body enabled:cursor-pointer enabled:hover:bg-lit disabled:text-ink-muted ${FOCUS}`}
        >
          <Sign picked={picked(option)} several={several} />
          <span
            dir="auto"
            className="min-w-0 flex-1 wrap-anywhere [text-align:-webkit-match-parent]"
          >
            {option}
            {details?.get(option) ? (
              <span className="block text-small text-ink-muted">{details.get(option)}</span>
            ) : null}
          </span>
        </button>
      ))}
    </div>
  );
}
