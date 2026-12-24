// The steps in the page that one card asks about (ARCHITECTURE §4.4), each in plain words: what it
// does, to which field and with what.
import type { AskStep } from "@applycalm/harness-bridge/asks";
import type { TFunction } from "i18next";
import { Fragment, type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ShownRoom, standsAlone } from "./approval-shown.ts";
import { fileName, stepSentence } from "./approval-step.ts";
import { LineText, LongText, ScrollBox } from "./ApprovalText.tsx";

const Strong = ({ text }: { readonly text: string }) => (
  <span className="font-medium">
    <LineText text={text} words />
  </span>
);

/** What the step works on, or the words for a part the page gives no name. */
function fieldOf(t: TFunction, { does, field }: AskStep): ReactNode {
  if (field !== undefined) return <Strong text={field} />;
  return does === "pressButton" ? t("approval.noButtonName") : t("approval.noFieldName");
}

function Step({ step, inList }: { readonly step: AskStep; readonly inList: boolean }) {
  const { t } = useTranslation();
  const { does, about, value = "" } = step;
  const shown = {
    field: fieldOf(t, step),
    value: <Strong text={does === "attach" ? fileName(value) : value} />,
  };
  return (
    <>
      <p className="text-body text-pretty">
        {stepSentence(t, step).map((part, index) => (
          <Fragment key={index}>{part.is === "words" ? part.text : shown[part.is]}</Fragment>
        ))}
      </p>
      {about.map((words, index) => (
        <p key={index} className="text-small text-ink-muted">
          <LineText text={words} words />
        </p>
      ))}
      {does === "attach" && value !== fileName(value) ? (
        <p className="text-small text-ink-muted">
          <LineText text={value} />
        </p>
      ) : null}
      {standsAlone(step) ? (
        <LongText text={value} label={t("approval.typingLabel")} words bare={inList} />
      ) : null}
    </>
  );
}

export function ApprovalSteps({ steps }: { readonly steps: readonly AskStep[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const most = use(ShownRoom).rows;
  const [first] = steps;
  if (steps.length === 1 && first !== undefined)
    return (
      <div className="mt-3 flex flex-col gap-1">
        <Step step={first} inList={false} />
      </div>
    );
  const more = steps.length - most;
  return (
    <>
      <div className="mt-3">
        <ScrollBox label={t("approval.stepsLabel")} tall>
          <ol className="flex flex-col gap-3">
            {steps.slice(0, most).map((step, index) => (
              <li key={index} className="flex flex-col gap-1">
                <Step step={step} inList />
              </li>
            ))}
          </ol>
        </ScrollBox>
      </div>
      {more > 0 ? (
        <p className="mt-1 text-small text-attention">
          {t("approval.notShown", { number: count(more, locale) })}
        </p>
      ) : null}
    </>
  );
}
