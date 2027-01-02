import CirclePause from "lucide-react-native/icons/circle-pause";
import Square from "lucide-react-native/icons/square";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { type Mark, Marked } from "../../parts/Marked.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { useComputerNow, useCvs, useDayNow } from "../../use.ts";
import { AddCv } from "../cvs/AddCv.tsx";
import { makesNew } from "../cvs/makes-new.ts";
import { needMark } from "../need-words.ts";
import { StartForm } from "../start/StartForm.tsx";
import type { CardOf } from "./card.ts";
import { limitWords, needsCv, stepsAfter } from "./next-step.ts";
import { sendsAgain } from "@applycalm/core/phone-side/waits";
import { whyWords } from "./why-words.ts";

/** The person's own Stop, Take control or work on another application is no fault. */
const BY_PERSON: readonly string[] = ["byPerson", "tookControl", "otherApplication"];
const OWN: Mark = { icon: Square, tone: "inkMuted", full: true };

/** The mark the application has in the list for the same, and a quiet one while nothing failed. */
function markOf(ended: CardOf["job"]["ended"]): Mark {
  if (ended === null) return { icon: CirclePause, tone: "inkMuted" };
  return BY_PERSON.includes(ended.reason) ? OWN : needMark("failed");
}

/** When the limit resets, by the computer's own clock where it named one. */
function Limit({ job: { ended, retry } }: Pick<CardOf, "job">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [there, here] = [useComputerNow(false), useDayNow()];
  const limit = { resetsAt: ended?.resetsAt, now: there ?? here, canRetry: retry !== null };
  return <Words>{limitWords(t, { ...limit, language })}</Words>;
}

/** Opens the sheet that starts an application from a link. */
function FromLink({ main }: { readonly main: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const closes = () => setOpen(false);
  return (
    <>
      <Button
        kind={main ? "main" : "plain"}
        label={t("start.title")}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <Sheet onClose={closes}>
          <StartForm onClose={closes} />
        </Sheet>
      ) : null}
    </>
  );
}

/** What a run that found no CV needs first, over Try again, which is the way on once there is one. */
function AfterNoCv({ tryAgain }: { readonly tryAgain: (main: boolean) => ReactNode }) {
  const needs = needsCv(useCvs().rows);
  return (
    <>
      {needs ? <AddCv /> : null}
      {tryAgain(!(needs && makesNew()))}
    </>
  );
}

/** The agent stopped, or its next step has not begun: why, what it said, what to do about it,
 * and Try again. */
export function StoppedCard({ job, open, off }: CardOf) {
  const { t } = useTranslation();
  const { application, ended, retry } = job;
  const { link, cv, signIn, limit } = stepsAfter(ended?.reason ?? null);
  const hasPress = link !== undefined || cv === true || retry !== null;
  const tryAgain = (main: boolean) =>
    retry === null ? null : (
      <Button
        kind={main ? "main" : "plain"}
        label={ended === null ? t("run.continue") : t("run.tryAgain")}
        disabled={off}
        onPress={() => {
          const { searchModel } = retry;
          void open.press({ name: "tryJobAgain", input: { application, searchModel } });
        }}
      />
    );
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...markOf(ended)} size="body" text={whyWords(t, ended?.reason ?? null)} />
        {ended?.said === undefined ? null : (
          <Quoted title={t("run.ended.agentSaid")} text={ended.said} />
        )}
        {signIn ? (
          <Words>{retry === null ? t("job.after.signInThere") : t("job.after.signIn")}</Words>
        ) : null}
        {limit ? <Limit job={job} /> : null}
        {retry === null || retry.searchModel === null ? null : (
          <Words size="small" tone="inkMuted">
            {t("run.searchRetry", { model: retry.searchModel })}
          </Words>
        )}
        {sendsAgain(job) ? (
          <Words tone="inkMuted">
            {ended === null ? t("cv.unansweredGoOn") : t("cv.unansweredTryAgain")}
          </Words>
        ) : null}
        {hasPress ? (
          <View style={{ gap: SPACE.m }}>
            {link === "main" ? <FromLink main /> : null}
            {cv ? <AfterNoCv tryAgain={tryAgain} /> : tryAgain(link !== "main")}
            {link === "second" ? <FromLink main={retry === null} /> : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
