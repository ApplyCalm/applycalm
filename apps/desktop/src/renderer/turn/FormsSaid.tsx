// What came of one answer for each form it went to, with the way on where one did not get it.
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { AppWindow, Bookmark, Check, CircleAlert, type LucideIcon, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { useName } from "./form-names.ts";
import { SaidLine } from "./SaidLine.tsx";
import { askKey } from "./question-steps.ts";
import { followsNow } from "./use-site-answers.ts";
import {
  type AnswerCame,
  type FormCame,
  savedBy,
  type SharedAnswers,
} from "./use-shared-answers.ts";

interface Look {
  readonly icon: LucideIcon;
  readonly tone: string;
}
const DONE: Look = { icon: Check, tone: "text-success" };
const TROUBLE: Look = { icon: CircleAlert, tone: "text-attention" };
const FAILED: Look = { icon: CircleAlert, tone: "text-danger" };

type Next = Extract<AnswerCame, { how: "kept" }>["next"];

const keptWords = (t: TFunction, next: Next, name: string): string =>
  ({
    goesOn: t("turn.said.form.goesOn", { name }),
    waits: t("turn.said.form.waits", { name }),
    more: t("turn.said.form.more", { name }),
    nothing: t("turn.said.answered", { name }),
  })[next];

const otherWords = (t: TFunction, how: Exclude<AnswerCame["how"], "kept">, name: string) =>
  ({
    already: t("turn.said.form.already", { name }),
    gone: t("turn.said.form.gone", { name }),
    unread: t("turn.said.form.unread", { name }),
    failed: t("turn.said.form.failed", { name }),
  })[how];

export interface FormsSaidProps {
  readonly forms: readonly FormCame[];
  readonly shared: Pick<SharedAnswers, "retry" | "retrying">;
}

/** One form's line, with Try again for it alone, or the way to look where nobody knows. */
function FormLine({ form, forms, shared }: FormsSaidProps & { readonly form: FormCame }) {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const { came, row, ask } = form;
  const name = useName(forms.map((one) => one.row))(row);
  const words =
    came.how === "kept"
      ? // It can have come into the line since it was read.
        keptWords(t, followsNow(came.next, row.id, line), name)
      : otherWords(t, came.how, name);
  const look = came.how === "kept" ? DONE : came.how === "failed" ? FAILED : TROUBLE;
  const trying = shared.retrying === askKey(ask);
  return (
    <SaidLine {...look} words={words}>
      {came.how === "failed" ? (
        <Button
          size="small"
          icon={RotateCcw}
          aria-busy={trying}
          disabled={shared.retrying !== undefined}
          onClick={() => shared.retry(form, forms)}
        >
          {trying ? t("turn.said.form.trying") : t("run.tryAgain")}
        </Button>
      ) : null}
      {came.how === "unread" ? (
        <PageLink icon={AppWindow} to={`workspace/${row.id}`} words={t("turn.openApplication")} />
      ) : null}
    </SaidLine>
  );
}

export function FormsSaid({ forms, shared }: FormsSaidProps) {
  const { t } = useTranslation();
  return (
    <>
      {forms.map((form) => (
        <FormLine key={askKey(form.ask)} {...{ form, forms, shared }} />
      ))}
      {savedBy(forms) ? (
        <SaidLine icon={Bookmark} tone="text-ink-muted" words={t("turn.said.form.saved")} />
      ) : null}
    </>
  );
}
