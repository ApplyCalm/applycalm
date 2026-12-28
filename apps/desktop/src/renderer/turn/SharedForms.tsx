// The forms that ask one question, each with its own tick and the way to its application.
import { CheckboxField } from "@applycalm/ui";
import { AppWindow } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { useName } from "./form-names.ts";
import { askKey, type TogetherStep } from "./question-steps.ts";
import { sharedDrafts } from "./shared-drafts.ts";

interface SharedFormsProps {
  readonly step: TogetherStep;
  readonly rows: readonly WaitingJob[];
  /** The forms that asked as the card came up, by askKey. */
  readonly seen: ReadonlySet<string>;
  readonly sending: boolean;
}

/** Whose form it is, and that it came after the person opened the question, where it did. */
function Whose({ row, late }: { readonly row: WaitingJob; readonly late: boolean }) {
  const { t } = useTranslation();
  const { company, role } = row;
  return (
    <span className="wrap-anywhere">
      <bdi className="text-body font-medium">{company === "" ? role : company}</bdi>
      {company === "" ? null : (
        <span className="block text-small text-ink-muted">
          <bdi>{role}</bdi>
        </span>
      )}
      {late ? (
        <span className="block text-small text-pretty text-attention">
          {t("turn.together.since")}
        </span>
      ) : null}
    </span>
  );
}

export function SharedForms({ step, rows, seen, sending }: SharedFormsProps) {
  const { t } = useTranslation();
  const name = useName(rows);
  const hint = useId();
  return (
    <fieldset aria-describedby={hint} data-part="goes-to" className="flex min-w-0 flex-col gap-1">
      <legend className="text-small font-medium">{t("turn.together.goesTo")}</legend>
      <p id={hint} className="text-small text-pretty text-ink-muted">
        {t("turn.together.goesToHint")}
      </p>
      <ul className="mt-1 flex flex-col divide-y divide-line">
        {step.asks.map((ask) => {
          const row = rows.find(({ id }) => id === ask.application);
          if (row === undefined) return null;
          const key = askKey(ask);
          return (
            <li
              key={key}
              data-application={row.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
            >
              <CheckboxField
                label={<Whose row={row} late={!seen.has(key)} />}
                checked={step.to.includes(ask)}
                disabled={sending}
                onCheckedChange={(on) => sharedDrafts.tick(ask, on)}
              />
              <PageLink
                icon={AppWindow}
                to={`workspace/${row.id}`}
                words={t("turn.openApplication")}
                detail={name(row)}
              />
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
