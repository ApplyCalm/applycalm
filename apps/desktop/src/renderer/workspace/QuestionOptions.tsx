import { FOCUS } from "@applycalm/ui";

interface QuestionOptionsProps {
  /** The id of the question's words, which name the group. */
  readonly labelledBy: string;
  readonly options: readonly string[];
  /** What an option means, by the option, shown under it. */
  readonly details?: ReadonlyMap<string, string>;
  /** The option the agent drafted or the person's kept answer names, if any. */
  readonly chosen: string;
  readonly disabled: boolean;
  readonly onPick: (option: string) => void;
}

/**
 * The form's own options for a question, a row each, built as T3 Code's question panel is
 * (ComposerPendingUserInputPanel.tsx): a press picks the option and sends it.
 */
export function QuestionOptions(props: QuestionOptionsProps) {
  const { labelledBy, options, details, chosen, disabled, onPick } = props;
  return (
    <div role="group" aria-labelledby={labelledBy} className="-mx-2 flex flex-col">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-choice
          aria-pressed={option === chosen}
          disabled={disabled}
          onClick={() => onPick(option)}
          className={`flex w-full items-start gap-2 rounded-control px-2 py-1.5 text-start text-body enabled:cursor-pointer enabled:hover:bg-lit disabled:text-ink-muted ${FOCUS}`}
        >
          <span className="flex h-[1lh] shrink-0 items-center">
            <span
              aria-hidden="true"
              className={`grid size-4 place-items-center rounded-full border ${option === chosen ? "border-accent bg-accent" : "border-line-strong bg-surface"}`}
            >
              {option === chosen ? <span className="size-1.5 rounded-full bg-on-accent" /> : null}
            </span>
          </span>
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
