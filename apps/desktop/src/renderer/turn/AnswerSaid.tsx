// What came of the person's last answer about addresses, over the page until they close it.
import { Icon, IconButton } from "@applycalm/ui";
import { Check, CircleAlert, type LucideIcon, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import type { SiteAnswers } from "./use-site-answers.ts";

const nameOf = ({ company, role }: WaitingJob): string => isolated(company === "" ? role : company);

interface LineProps {
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly words: string;
}

function Line({ icon, tone, words }: LineProps) {
  return (
    <p className="flex items-start gap-2 text-body">
      <Icon icon={icon} className={`mt-1 ${tone}`} />
      <span className="min-w-0 text-pretty wrap-anywhere">{words}</span>
    </p>
  );
}

function Lines({ said }: { readonly said: NonNullable<SiteAnswers["said"]> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { yes, no, changed, already, failed } = said;
  const many = yes.length;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 self-center">
      {many === 0 ? null : (
        <Line
          icon={Check}
          tone="text-success"
          words={t("turn.said.yes", { count: many, n: count(many, locale) })}
        />
      )}
      {no.map((row) => (
        <Line
          key={row.id}
          icon={X}
          tone="text-ink-muted"
          words={t("turn.said.no", { name: nameOf(row) })}
        />
      ))}
      {changed.map((row) => (
        <Line
          key={row.id}
          icon={CircleAlert}
          tone="text-attention"
          words={t("turn.said.changed", { name: nameOf(row) })}
        />
      ))}
      {already.map((row) => (
        <Line
          key={row.id}
          icon={CircleAlert}
          tone="text-attention"
          words={t("turn.said.already", { name: nameOf(row) })}
        />
      ))}
      {failed.map((row) => (
        <Line
          key={row.id}
          icon={CircleAlert}
          tone="text-danger"
          words={t("turn.said.failed", { name: nameOf(row) })}
        />
      ))}
    </div>
  );
}

/** Always there for a screen reader, which hears only what comes into a part it knows. */
export function AnswerSaid({ said, dismiss }: Pick<SiteAnswers, "said" | "dismiss">) {
  const { t } = useTranslation();
  return (
    <div role="status" data-part="answer-said">
      {said === undefined ? null : (
        <div
          data-kept=""
          className="flex items-start gap-3 rounded-card border border-line bg-raised p-3"
        >
          <Lines said={said} />
          <IconButton icon={X} name={t("turn.said.dismiss")} onClick={dismiss} />
        </div>
      )}
    </div>
  );
}
