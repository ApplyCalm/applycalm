// The foot of a question that several forms ask, which stays in sight at the end of a long card:
// whether to save the answer, asked once, and the button that says for how many forms it is.
import { Button, CheckboxField, Icon } from "@applycalm/ui";
import { LoaderCircle, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ANSWER_MAX } from "../../shared/job.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";

interface SharedFootProps {
  /** How many forms the answer is for. */
  readonly many: number;
  readonly text: string;
  readonly save: boolean;
  /** How many of them are done while it is on its way. */
  readonly done: number | undefined;
  readonly retrying: boolean;
  readonly onSave: (save: boolean) => void;
}

/** Why the button is off, which it says in place of its own words. */
function useOff({ many, text, retrying }: Pick<SharedFootProps, "many" | "text" | "retrying">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { length } = text.trim();
  if (retrying) return t("turn.together.onItsWay");
  if (many === 0) return t("turn.together.sendNone");
  if (length === 0) return t("turn.together.writeFirst");
  return length > ANSWER_MAX
    ? t("turn.together.tooLong", { max: count(ANSWER_MAX, locale) })
    : undefined;
}

export function SharedFoot({ many, text, save, done, retrying, onSave }: SharedFootProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const off = useOff({ many, text, retrying });
  const sending = done !== undefined;
  const n = count(many, locale);
  const words = sending
    ? t("turn.together.sending", { count: many, done: count(done, locale), n })
    : (off ?? t("turn.together.send", { count: many, n }));
  return (
    <div
      data-part="shared-foot"
      className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-3 rounded-b-card border-t border-line bg-raised px-4 py-3"
    >
      <CheckboxField
        label={t("question.save")}
        checked={save}
        disabled={sending || retrying}
        onCheckedChange={onSave}
      />
      <Button
        type="submit"
        kind="main"
        className="ms-auto"
        aria-busy={sending}
        disabled={sending || off !== undefined}
        {...(sending ? {} : { icon: Send, pointing: true })}
      >
        {sending ? (
          <Icon icon={LoaderCircle} className="animate-spin motion-reduce:animate-none" />
        ) : null}
        <span aria-live="polite" className="tabular-nums">
          {words}
        </span>
      </Button>
    </div>
  );
}
