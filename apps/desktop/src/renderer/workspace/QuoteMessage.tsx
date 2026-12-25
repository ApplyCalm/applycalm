// Quotes a reply of the agent's in the message box, as T3 Code's "Cite" does: the part of it the
// person selected, or else the whole of it.
import { IconButton } from "@applycalm/ui";
import { Quote } from "lucide-react";
import { type RefObject, useContext } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { boxes } from "./box-draft.ts";
import { HIDDEN } from "./CopyMessage.tsx";
import { focusFieldEnd } from "./field-end.ts";
import { DraftOwnerContext, useKept } from "./kept.ts";
import { editBox, edits } from "./queued-edit.ts";
import { withQuote } from "./quote.ts";
import { closeSide } from "./side-box.ts";

/** The words selected inside `element`, whatever else the selection covers. */
export function selectedIn(element: HTMLElement): string {
  const selection = document.getSelection();
  if (selection === null || selection.rangeCount === 0) return "";
  const picked = selection.getRangeAt(0);
  const inside = document.createRange();
  inside.selectNodeContents(element);
  if (!picked.intersectsNode(element)) return "";
  if (picked.compareBoundaryPoints(Range.START_TO_START, inside) > 0)
    inside.setStart(picked.startContainer, picked.startOffset);
  if (picked.compareBoundaryPoints(Range.END_TO_END, inside) < 0)
    inside.setEnd(picked.endContainer, picked.endOffset);
  return picked.collapsed ? "" : inside.toString().trim();
}

/** Puts a quote of the agent's words in the message box of `application`, and gives the box the keys. */
export function useQuote(application: string) {
  const [edit] = useKept(edits, application);
  // While the person changes a queued message, the box on screen is that message's.
  const key = edit === undefined ? application : editBox(application);
  const [{ held = false, sending = false }] = useKept(boxes, key);
  const quote = (text: string) => {
    flushSync(() => {
      // A side chat over the box gives its place back.
      closeSide(application);
      boxes.change(key, (box) => ({ ...box, text: withQuote(box.text, text) }));
    });
    focusFieldEnd();
  };
  return { quote, off: held || (edit !== undefined && sending) };
}

interface QuoteMessageProps {
  readonly words: RefObject<HTMLElement | null>;
  /** The application whose box takes the quote. */
  readonly application: string;
}

function QuoteButton({ words, application }: QuoteMessageProps) {
  const { t } = useTranslation();
  const { quote, off } = useQuote(application);
  const press = () => {
    if (words.current === null) return;
    quote(selectedIn(words.current) || (words.current.textContent ?? ""));
  };
  return (
    <span className={`absolute start-6 top-full -mt-1 flex ${HIDDEN}`}>
      <IconButton
        size="small"
        data-quote-message=""
        icon={Quote}
        name={t("feed.quoteMessage")}
        disabled={off}
        // A press would otherwise drop the selection it quotes.
        onMouseDown={(event) => event.preventDefault()}
        onClick={press}
      />
    </span>
  );
}

/** The button, where the screen has a message box that keeps a draft. A drawing has none. */
export function QuoteMessage({ words }: Pick<QuoteMessageProps, "words">) {
  const application = useContext(DraftOwnerContext);
  return application === undefined ? null : <QuoteButton words={words} application={application} />;
}
