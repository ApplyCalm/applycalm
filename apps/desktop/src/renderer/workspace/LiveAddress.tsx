// The browser's address field, and the line under the toolbar when it can't open what was typed.
import { FOCUS, Icon } from "@applycalm/ui";
import { Schema } from "effect";
import { CircleAlert } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddressTextSchema, type TabState } from "../../shared/browser.ts";
import {
  answered,
  atAnotherTab,
  isAnotherTab,
  NEW_FIELD,
  tabMoved,
  typed,
  whileAt,
} from "./address-draft.ts";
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
  const another = isAnotherTab(lastTab, tabs) || beside !== lastBeside;
  if (tab !== lastTab) setLastTab(tab);
  if (beside !== lastBeside) setLastBeside(beside);
  if (shown !== lastShown) setLastShown(shown);
  if (another) setField(atAnotherTab(field));
  else if (shown !== lastShown) setField({ ...field, draft: tabMoved(field.draft) });
  const text = field.draft.typed ?? shown;
  // The tab and the address it shows now, which a send compares once it answers. They are of the
  // screen the person sees, so an answer finds no older ones.
  const now = useRef({ stay: field.stay, shown });
  useLayoutEffect(() => {
    now.current = { stay: field.stay, shown };
  }, [field.stay, shown]);
  const send = () => {
    // The bridge refuses an address it cannot take, which is the person's mistake, not a trouble.
    if (!Schema.is(AddressTextSchema)(text)) {
      setField((held) => ({ ...held, refused: true }));
      return;
    }
    void whileAt(() => now.current.stay, window.applycalm.openPage(text), {
      answered: (opens) => {
        const moved = now.current.shown !== shown;
        setField((held) => answered(held, { address: text, opens, moved }));
      },
      came: onAnswer,
      failed: onTrouble,
    });
  };
  return {
    text,
    refused: field.refused,
    edit: (next) => {
      setField((held) => ({ ...held, draft: typed(held.draft, next), refused: false }));
    },
    send,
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
