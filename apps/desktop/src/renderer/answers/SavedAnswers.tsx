// Saved answers (PRD, Screens: "Searchable, editable, deletable"): the answers the person saved on
// question cards, which the agent types when a form asks the same question. Drawn on 2026-12-03
// while the owner was away (PROGRESS, Questions 17).
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SavedAnswer } from "../../shared/answers.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { dayMonth } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ActionLink, Rows } from "../profile/parts.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import type { SettingsState } from "../use-settings.ts";
import { ContentText, PageHeader, SearchField } from "@applycalm/ui";
import { searchAnswers } from "./search.ts";

function AnswerRow({ answer }: { readonly answer: SavedAnswer }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base } = useFrameData();
  return (
    <li className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <ContentText className="text-body font-medium">{answer.question}</ContentText>
        <ContentText lang={answer.language} className="text-body text-ink-muted">
          {answer.answer}
        </ContentText>
        <p className="text-meta text-ink-muted">
          {t("answers.changed", { day: dayMonth(new Date(answer.changedAt), locale) })}
        </p>
      </div>
      <ActionLink
        href={`${base}answers/${answer.id}`}
        icon={Pencil}
        name={t("answers.edit", { question: answer.question })}
      >
        {t("profile.edit")}
      </ActionLink>
    </li>
  );
}

/** The search box and the answers that hold every word of it. */
function Found({ answers, query }: { readonly answers: readonly SavedAnswer[]; query: string }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState(query);
  const found = searchAnswers(answers, search);
  return (
    <>
      <SearchField
        label={t("answers.search")}
        placeholder={t("answers.searchHint")}
        value={search}
        onChange={setSearch}
      />
      {found.length === 0 ? (
        <p role="status" className="text-body text-ink-muted">
          {t("answers.noMatch", { query: search.trim() })}
        </p>
      ) : (
        <Rows>
          {found.map((answer) => (
            <AnswerRow key={answer.id} answer={answer} />
          ))}
        </Rows>
      )}
    </>
  );
}

function NoAnswers() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body font-medium">{t("answers.none")}</p>
      <p className="text-body text-ink-muted">{t("answers.noneHint")}</p>
    </div>
  );
}

interface SavedAnswersProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Undefined while the answers are read, when the page shows its header only. */
  readonly answers: readonly SavedAnswer[] | undefined;
  /** Reads once more, once they could not be read. */
  readonly readAgain?: (() => Promise<void>) | undefined;
  /** The search the page opens with, as a preview page draws it. */
  readonly query?: string;
}

export function SavedAnswers({ route, state, answers, readAgain, query = "" }: SavedAnswersProps) {
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current="answers" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.answers")} />
        <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-6">
            {readAgain === undefined ? null : (
              <ReadFailed words={t("answers.readFailed")} again={readAgain} />
            )}
            {answers === undefined ? null : answers.length === 0 ? (
              <NoAnswers />
            ) : (
              <>
                <p className="text-body text-ink-muted">{t("answers.intro")}</p>
                <Found answers={answers} query={query} />
              </>
            )}
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
