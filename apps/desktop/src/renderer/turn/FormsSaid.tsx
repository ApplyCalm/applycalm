// What came of one answer for the forms it went to, with the way on where one did not get it.
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { AppWindow, Bookmark, Check, CircleAlert, type LucideIcon, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ANSWER_MAX } from "../../shared/job.ts";
import { count as counted } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { useAside } from "./aside.ts";
import { useName, useNames } from "./form-names.ts";
import { leadsThere, type Result, type ResultLine, resultLines } from "./form-results.ts";
import { SaidLine } from "./SaidLine.tsx";
import { askKey } from "./question-steps.ts";
import { useNotAgain } from "./shared-drafts.ts";
import { followsNow } from "./use-site-answers.ts";
import { type FormCame, savedBy, type SharedAnswers } from "./use-shared-answers.ts";

interface Look {
  readonly icon: LucideIcon;
  readonly tone: string;
}
const DONE: Look = { icon: Check, tone: "text-success" };
const TROUBLE: Look = { icon: CircleAlert, tone: "text-attention" };
const FAILED: Look = { icon: CircleAlert, tone: "text-danger" };

const LOOKS: Readonly<Record<Result, Look>> = {
  goesOn: DONE,
  waits: DONE,
  more: DONE,
  nothing: DONE,
  already: TROUBLE,
  gone: TROUBLE,
  unread: TROUBLE,
  failed: FAILED,
  aside: FAILED,
};

const wordsOf = (t: TFunction, result: Result, count: number, names: string): string =>
  ({
    goesOn: t("turn.said.form.goesOn", { count, names }),
    waits: t("turn.said.form.waits", { count, names }),
    more: t("turn.said.form.more", { count, names }),
    nothing: t("turn.said.form.kept", { count, names }),
    already: t("turn.said.form.already", { count, names }),
    gone: t("turn.said.form.gone", { count, names }),
    unread: t("turn.said.form.unread", { count, names }),
    failed: t("turn.said.form.failed", { name: names }),
    aside: t("turn.said.form.aside", { name: names }),
  })[result];

export interface FormsSaidProps {
  readonly forms: readonly FormCame[];
  readonly shared: Pick<SharedAnswers, "retry" | "retrying" | "sending">;
}

/** Sends the answer on show to the one form that has none, or says what it needs first. */
function TryAgain({ form, forms, shared }: FormsSaidProps & { readonly form: FormCame }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const not = useNotAgain(form.ask);
  const trying = shared.retrying === askKey(form.ask);
  const why = {
    empty: t("turn.said.form.writeFirst"),
    files: t("turn.said.form.withFiles"),
    long: t("turn.together.tooLong", { max: counted(ANSWER_MAX, locale) }),
  };
  return (
    <Button
      size="small"
      icon={RotateCcw}
      aria-busy={trying}
      disabled={shared.retrying !== undefined || shared.sending !== undefined || not !== undefined}
      onClick={() => shared.retry(form, forms)}
    >
      {trying ? t("turn.said.form.trying") : not === undefined ? t("run.tryAgain") : why[not]}
    </Button>
  );
}

/** The way to each application of a line. With several, each link says whose it is. */
function Links({ forms }: Pick<ResultLine, "forms">) {
  const { t } = useTranslation();
  const name = useName(forms.map(({ row }) => row));
  const alone = forms.length === 1;
  return forms.map(({ row }) => (
    <PageLink
      key={row.id}
      icon={AppWindow}
      to={`workspace/${row.id}`}
      words={alone ? t("turn.openApplication") : t("turn.said.form.open", { name: name(row) })}
      detail={alone ? name(row) : undefined}
    />
  ));
}

export function FormsSaid({ forms, shared }: FormsSaidProps) {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const names = useNames(forms.map(({ row }) => row));
  const aside = useAside();
  // One can have come into the line since it was read, or been put aside.
  const lines = resultLines(forms, {
    next: (after, application) => followsNow(after, application, line),
    aside,
  });
  return (
    <>
      {lines.map(({ result, forms: own }) => (
        <SaidLine
          key={askKey(own[0].ask)}
          {...LOOKS[result]}
          kept={own.map(({ ask }) => askKey(ask)).join(" ")}
          words={wordsOf(t, result, own.length, names(own.map(({ ask }) => ask)))}
        >
          {result === "failed" ? <TryAgain form={own[0]} {...{ forms, shared }} /> : null}
          {leadsThere(result) ? <Links forms={own} /> : null}
        </SaidLine>
      ))}
      {savedBy(forms) ? (
        <SaidLine icon={Bookmark} tone="text-ink-muted" words={t("turn.said.form.saved")} />
      ) : null}
    </>
  );
}
