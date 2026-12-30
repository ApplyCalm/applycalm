// What came of the person's last answer on Your turn, over the page until they close it.
import { IconButton } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { Check, CircleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { FormsSaid, type FormsSaidProps } from "./FormsSaid.tsx";
import { SaidLine } from "./SaidLine.tsx";
import { type Answered, type Follows, followsNow, type SiteAnswers } from "./use-site-answers.ts";

const nameOf = ({ company, role }: WaitingJob): string => isolated(company === "" ? role : company);

const DONE = { icon: Check, tone: "text-success" };
const TROUBLE = { icon: CircleAlert, tone: "text-attention" };

const yesWords = (t: TFunction, next: Follows, many: number, n: string): string =>
  ({
    goesOn: t("turn.said.yes", { count: many, n }),
    waits: t("turn.said.yesWaits", { count: many, n }),
    form: t("turn.said.yesForm", { count: many, n }),
    nothing: t("turn.said.yesOnly", { count: many, n }),
  })[next];

/** How many have a yes, by what the agent does with them now. */
function Yes({ yes }: Pick<Answered, "yes">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line } = useFrameData();
  const nexts = yes.map(({ row, next }) => followsNow(next, row.id, line));
  return (["goesOn", "waits", "form", "nothing"] as const).map((next) => {
    const many = nexts.filter((one) => one === next).length;
    if (many === 0) return null;
    const words = yesWords(t, next, many, count(many, locale));
    return <SaidLine key={next} {...DONE} words={words} />;
  });
}

type Shared = Pick<FormsSaidProps, "shared">;

function Lines({ said, shared }: Shared & { readonly said: Answered }) {
  const { t } = useTranslation();
  const lines = [
    ["approved", DONE, (name: string) => t("turn.said.approved", { name })],
    ["answered", DONE, (name: string) => t("turn.said.answered", { name })],
    ["leftBlank", DONE, (name: string) => t("turn.said.leftBlank", { name })],
    ["no", { icon: X, tone: "text-ink-muted" }, (name: string) => t("turn.said.no", { name })],
    ["changed", TROUBLE, (name: string) => t("turn.said.changed", { name })],
    ["late", TROUBLE, (name: string) => t("turn.said.late", { name })],
    ["already", TROUBLE, (name: string) => t("turn.said.already", { name })],
    ["unread", TROUBLE, (name: string) => t("turn.said.unread", { name })],
    [
      "failed",
      { icon: CircleAlert, tone: "text-danger" },
      (name: string) => t("turn.said.failed", { name }),
    ],
  ] as const;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 self-center">
      <Yes yes={said.yes} />
      <FormsSaid forms={said.forms} shared={shared} />
      {lines.flatMap(([what, look, words]) =>
        said[what].map((row) => (
          <SaidLine key={`${what} ${row.id}`} {...look} words={words(nameOf(row))} />
        )),
      )}
    </div>
  );
}

/**
 * Always there for a screen reader, which hears only what comes into a part it knows. It stays in
 * sight at the top of a list the person scrolled, as the button they pressed can be at its end.
 */
export function AnswerSaid({
  said,
  dismiss,
  shared,
}: Shared & Pick<SiteAnswers, "said" | "dismiss">) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      data-part="answer-said"
      // The band under the card hides what scrolls behind it. With no answer it leaves no gap.
      className={said === undefined ? "-mt-4" : "sticky top-0 z-10 -my-2 bg-surface py-2"}
    >
      {said === undefined ? null : (
        <div
          data-kept=""
          className="flex items-start gap-3 rounded-card border border-line-strong bg-raised p-3"
        >
          <Lines said={said} shared={shared} />
          <IconButton icon={X} name={t("turn.said.dismiss")} onClick={dismiss} />
        </div>
      )}
    </div>
  );
}
