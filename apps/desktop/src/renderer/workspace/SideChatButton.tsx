// Opens and closes the side chat from the application's header, as T3 Code's panel button does, and
// says while it is closed that a question is at work or was answered.
import { IconButton } from "@applycalm/ui";
import { LoaderCircle, MessageSquareText } from "lucide-react";
import { use } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { focusFieldEnd } from "./field-end.ts";
import { useKept } from "./kept.ts";
import { closeSide, sideMark, sides } from "./side-box.ts";
import { SideChatContext } from "./use-side-chat.ts";

export function SideChatButton({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const { questions, failed } = use(SideChatContext);
  const [{ open, seen }, change] = useKept(sides, application);
  if (questions === undefined && !failed) return null;
  const mark = open || questions === undefined ? undefined : sideMark(questions, seen, failed);
  const names = { working: t("side.openWorking"), new: t("side.openNew") };
  const press = () => {
    if (!open) return change((now) => ({ ...now, open: true }));
    flushSync(() => closeSide(application));
    focusFieldEnd();
  };
  return (
    <span className="relative inline-flex shrink-0">
      <IconButton
        data-part="side-button"
        icon={mark === "working" ? LoaderCircle : MessageSquareText}
        turning={mark === "working"}
        name={mark === undefined ? t("side.name") : names[mark]}
        aria-expanded={open}
        kind={open ? "on" : "plain"}
        onClick={press}
      />
      {mark === "new" ? (
        <span
          aria-hidden
          className="pointer-events-none absolute end-1 top-1 size-2 rounded-full bg-link"
        />
      ) : null}
    </span>
  );
}
