// The box of Find jobs, where the person writes what they look for, with the chips of their
// profile under it (screen 1 of the approved design). Its arrow has the web searched for them.
import { FOCUS, Icon, IconButton, inputDirection } from "@applycalm/ui";
import { ArrowUp, Plus } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { WISH_MAX } from "../../shared/find-jobs.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { BOX, BOX_AT_REST, FIELD, FOOT } from "../workspace/composer-look.ts";
import { ADD_CHIP, ADD_ITEM, Chip, ChipOff, Chips } from "./Chips.tsx";
import type { Sought } from "./use-sought.ts";

// Named once, so a word that does not fit takes the focus back at no other press on the page.
const focused = (field: HTMLInputElement | null) => field?.focus();

/** The dashed button, which becomes a field for one more chip. */
function AddChip({ sought }: Pick<StartBoxProps, "sought">) {
  const { t } = useTranslation();
  const { adding: draft, setAdding: setDraft, add } = sought;
  const button = useRef<HTMLButtonElement>(null);
  const goesBack = useRef(false);
  // The field a key closed took the focus with it.
  useEffect(() => {
    if (draft === undefined && goesBack.current) button.current?.focus();
    goesBack.current = false;
  }, [draft]);
  if (draft === undefined)
    return (
      <li className={ADD_ITEM}>
        <button ref={button} type="button" className={ADD_CHIP} onClick={() => setDraft("")}>
          <Icon icon={Plus} />
          {t("findJobs.add")}
        </button>
      </li>
    );
  const keep = () => {
    const closes = draft.trim() === "" || add(draft);
    if (closes) setDraft(undefined);
    return closes;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key !== "Escape" && event.key !== "Enter") return;
    event.preventDefault();
    if (event.key === "Escape") setDraft(undefined);
    // One that Enter could not add keeps its field, which a press elsewhere can close.
    goesBack.current = event.key === "Escape" || keep();
  };
  return (
    <li>
      <input
        // The person pressed Add to write here.
        ref={focused}
        type="text"
        dir={inputDirection(draft)}
        aria-label={t("findJobs.addName")}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={onKeyDown}
        className={`h-8 w-48 rounded-control border border-line-strong bg-surface px-2 text-small text-ink ${FOCUS}`}
      />
    </li>
  );
}

interface StartBoxProps {
  readonly sought: Sought;
  /** Has the web searched for pages with these wishes. */
  readonly onSend: (wishes: readonly string[]) => void;
  readonly sending: boolean;
  /** The menu of the agent that reads the list. */
  readonly agent: ReactNode;
  /** Why the chosen agent can't search the web, where it can't. */
  readonly cannot: ReactNode | undefined;
}

function WishField({ sought, onSend }: { readonly sought: Sought; readonly onSend: () => void }) {
  const { t } = useTranslation();
  const { text, setText, trouble } = sought;
  return (
    <textarea
      dir={inputDirection(text)}
      rows={2}
      aria-labelledby="find-ask"
      aria-describedby={trouble === undefined ? undefined : "find-trouble"}
      placeholder={t("findJobs.placeholder")}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey) return;
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        onSend();
      }}
      className={`${FIELD} max-h-52`}
    />
  );
}

/** Why the words written last did not fit. */
function Trouble({ why }: { readonly why: Sought["trouble"] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <p
      id="find-trouble"
      role="alert"
      className={why === undefined ? "sr-only" : "text-small text-danger"}
    >
      {why === "most" ? t("findJobs.most") : null}
      {why === "tooLong" ? t("findJobs.tooLong", { max: count(WISH_MAX, locale) }) : null}
    </p>
  );
}

export function StartBox({ sought, onSend, sending, agent, cannot }: StartBoxProps) {
  const { t } = useTranslation();
  const { chips, press, any, trouble, all } = sought;
  const ready = !sending && cannot === undefined && any;
  const send = () => {
    const wishes = ready ? all() : undefined;
    if (wishes !== undefined && wishes.length > 0) onSend(wishes);
  };
  const off = chips.some(({ on }) => !on);
  const untouched = chips.length > 0 && chips.every(({ kind, on }) => kind !== "own" && on);
  return (
    <section aria-labelledby="find-ask" className="flex flex-col gap-3">
      <h2 id="find-ask" className="text-heading font-medium">
        {t("findJobs.ask")}
      </h2>
      <form
        className={`${BOX} ${BOX_AT_REST}`}
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <WishField sought={sought} onSend={send} />
        <div className={`${FOOT} justify-between`}>
          <div className="min-w-0">{agent}</div>
          <IconButton
            type="submit"
            icon={ArrowUp}
            shape="round"
            kind={ready ? "main" : "outlined"}
            name={t("findJobs.next")}
            disabled={!ready}
          />
        </div>
      </form>
      {cannot}
      <Trouble why={trouble} />
      <p className="text-small text-ink-muted">
        {untouched ? t("findJobs.fromProfile") : off ? t("findJobs.someOff") : t("findJobs.yours")}
      </p>
      <Chips label={t("findJobs.yours")}>
        {chips.map((chip) =>
          chip.on ? (
            <Chip key={chip.text} name={chip.text} onRemove={() => press(chip)} />
          ) : (
            <ChipOff key={chip.text} name={chip.text} onAdd={() => press(chip)} />
          ),
        )}
        <AddChip sought={sought} />
      </Chips>
    </section>
  );
}
