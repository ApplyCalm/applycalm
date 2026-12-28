// What a form says when what it was opened on was changed or removed on another device meanwhile
// (DESIGN.md, The CVs page). Nothing was saved, and the person chooses which of the two stays.
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { CircleAlert } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

/** A field by its name, with what it says. */
export type Said = readonly [name: string, says: string];

/** The words of the card, each in the person's language. */
export interface ElsewhereWords {
  readonly title: string;
  readonly help: string;
  /** Over what the newer one says. */
  readonly now: string;
  /** For a change of nothing the form shows. */
  readonly elsewhere: string;
  readonly none: string;
  readonly take: string;
  readonly takeHelp: string;
  readonly over: string;
  readonly goneTitle: string;
  readonly goneHelp: string;
  readonly leave: string;
}

interface AnswerProps {
  readonly part: string;
  readonly title: string;
  readonly help: string;
  readonly children: ReactNode;
}

/**
 * The form's answer to one save that kept nothing, which starts anew with the next. It takes the focus,
 * so that it is in view and read aloud, and so that the next Enter lands on no field and no button.
 */
function Answer({ part, title, help, children }: AnswerProps) {
  const card = useRef<HTMLElement>(null);
  const [name, about] = [useId(), useId()];
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest" });
    card.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-labelledby={name}
      aria-describedby={about}
      data-part={part}
      className={`flex scroll-m-4 flex-col gap-3 rounded-card border border-line bg-raised p-4 text-body ${FOCUS}`}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-attention">
          <Icon icon={CircleAlert} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={name} className="font-medium">
            {title}
          </h2>
          <p id={about} className="text-pretty">
            {help}
          </p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** What the newer one says for each field that changed. */
function Newer({
  said,
  words,
}: {
  readonly said: readonly Said[];
  readonly words: ElsewhereWords;
}) {
  if (said.length === 0) return <p className="text-pretty">{words.elsewhere}</p>;
  return (
    <>
      <p>{words.now}</p>
      <dl className="flex flex-col gap-2">
        {said.map(([name, says]) => (
          <div key={name}>
            <dt className="text-small text-ink-muted">{name}</dt>
            <dd className="wrap-anywhere whitespace-pre-line">
              <bdi>{says || words.none}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

interface ElsewhereProps {
  /** Names the card for the tests. */
  readonly part: string;
  /** Which refused save this answers. */
  readonly save: number;
  readonly words: ElsewhereWords;
  /** What changed, or null once it was removed. */
  readonly said: readonly Said[] | null;
  /** Opens the form anew on the newer one. */
  readonly onTake: () => void;
  /** Leaves for the page of all of them. */
  readonly onLeave: () => void;
  /** Saves `form` over the newer one, for the one press on the button that says so. */
  readonly onOver: (form: HTMLFormElement) => void;
}

/** It was changed or removed on another device, with the ways on. No button here submits the form, as
 * Enter in a field would press it. */
export function Elsewhere(props: ElsewhereProps) {
  const { part, save, words, said, onTake, onLeave, onOver } = props;
  if (said === null)
    return (
      <Answer key={save} part={part} title={words.goneTitle} help={words.goneHelp}>
        <div>
          <Button onClick={onLeave}>{words.leave}</Button>
        </div>
      </Answer>
    );
  return (
    <Answer key={save} part={part} title={words.title} help={words.help}>
      <Newer {...{ said, words }} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onTake}>{words.take}</Button>
        <Button
          onClick={({ currentTarget: { form } }) => {
            if (form !== null) onOver(form);
          }}
        >
          {words.over}
        </Button>
      </div>
      <p className="text-small text-pretty text-ink-muted">{words.takeHelp}</p>
    </Answer>
  );
}
