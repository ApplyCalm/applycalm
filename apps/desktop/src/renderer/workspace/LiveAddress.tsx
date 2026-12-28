// The browser's address field, and the line under the toolbar when it can't open what was typed.
import { FOCUS, Icon } from "@applycalm/ui";
import { Schema } from "effect";
import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddressTextSchema, type TabState } from "../../shared/browser.ts";
import { answered, atAnotherTab, NEW_FIELD, tabMoved, typed } from "./address-draft.ts";
import { ROW } from "./PointBar.tsx";

interface FieldOptions {
  /** The tabs. What the person types in one stays out of another. */
  readonly tabs: Pick<TabState, "tabs" | "shown"> | undefined;
  /** The application beside whose list the pane stands. What was typed for one is none of another's. */
  readonly beside?: string | undefined;
  /** The tab's address, which the field shows until the person types. */
  readonly shown: string;
  readonly onTrouble: () => void;
  /** The bridge answered, so a trouble shown before is over. */
  readonly onAnswer: () => void;
}

interface AddressField {
  readonly text: string;
  /** Whether the text sent last is no address. */
  readonly refused: boolean;
  readonly edit: (text: string) => void;
  readonly send: () => void;
}

/** The address the person types, kept as `address-draft.ts` says. */
export function useAddressField(options: FieldOptions): AddressField {
  const { tabs, beside, shown, onTrouble, onAnswer } = options;
  const tab = tabs?.tabs[tabs.shown]?.id;
  const [field, setField] = useState(NEW_FIELD);
  const [lastShown, setLastShown] = useState(shown);
  const [lastTab, setLastTab] = useState(tab);
  const [lastBeside, setLastBeside] = useState(beside);
  // The first tab can come while the person types its address. The plus can bring the second with it.
  const came = lastTab === undefined && tabs?.shown === 0;
  const another = tab !== lastTab && tab !== undefined && !came;
  if (tab !== lastTab) setLastTab(tab);
  if (beside !== lastBeside) setLastBeside(beside);
  if (shown !== lastShown) setLastShown(shown);
  if (another || beside !== lastBeside) setField(atAnotherTab(field));
  else if (shown !== lastShown) setField({ ...field, draft: tabMoved(field.draft) });
  const text = field.draft.typed ?? shown;
  // The address the tab shows now, which a send compares once it answers.
  const nowShown = useRef(shown);
  useEffect(() => {
    nowShown.current = shown;
  }, [shown]);
  const submit = async () => {
    const sent = { stay: field.stay, address: text };
    const before = shown;
    // The bridge refuses an address it cannot take, which is the person's mistake, not a trouble.
    if (!Schema.is(AddressTextSchema)(sent.address)) {
      setField((now) => ({ ...now, refused: true }));
      return;
    }
    const opens = await window.applycalm.openPage(sent.address);
    const moved = nowShown.current !== before;
    setField((now) => answered(now, { ...sent, opens, moved }));
    onAnswer();
  };
  return {
    text,
    refused: field.refused,
    edit: (next) => {
      setField((now) => ({ ...now, draft: typed(now.draft, next), refused: false }));
    },
    send: () => {
      submit().catch(onTrouble);
    },
  };
}

const REFUSED = "address-refused";

export function LiveAddress({ field }: { readonly field: AddressField }) {
  const { t } = useTranslation();
  const { text, refused } = field;
  return (
    <form
      className="mx-1 flex min-w-0 flex-1 @min-[44em]/toolbar:min-w-[12em]"
      onSubmit={(event) => {
        event.preventDefault();
        field.send();
      }}
    >
      <input
        data-part="address"
        type="text"
        dir={text === "" ? undefined : "ltr"}
        inputMode="url"
        spellCheck={false}
        autoComplete="off"
        aria-label={t("browser.address")}
        aria-invalid={refused}
        aria-describedby={refused ? REFUSED : undefined}
        placeholder={t("browser.typeAddress")}
        value={text}
        onChange={(event) => field.edit(event.target.value)}
        className={`h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-small text-ink placeholder:text-ink-muted aria-invalid:outline-2 aria-invalid:outline-danger ${FOCUS}`}
      />
    </form>
  );
}

/** Under the toolbar: what the field takes, once it was sent words that are no address. */
export function AddressRefused({ field }: { readonly field: AddressField }) {
  const { t } = useTranslation();
  if (!field.refused) return null;
  return (
    <div data-part="address-refused" className={ROW}>
      <Icon icon={CircleAlert} className="me-1 text-danger" />
      <p id={REFUSED} role="alert" className="min-w-0 flex-1">
        {t("browser.notAnAddress")}
      </p>
    </div>
  );
}
