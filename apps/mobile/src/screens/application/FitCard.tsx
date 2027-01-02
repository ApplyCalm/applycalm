import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LucideIcon } from "lucide-react-native";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../../screens.ts";
import { isolated, joined } from "../../isolated.ts";
import { choiceOf, type Fit, type Picked } from "@applycalm/core/phone-side/fit-choice";
import { nameOfLanguage } from "../../language-names.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Option } from "../../parts/Option.tsx";
import { OwnSide } from "../../parts/OwnSide.tsx";
import { Question } from "../../parts/Question.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { type Colours, SPACE } from "../../theme/tokens.ts";
import { AddCv } from "../cvs/AddCv.tsx";
import { needMark, needWords } from "../need-words.ts";
import type { CardOf } from "./card.ts";

interface FitProps extends CardOf {
  readonly fit: Fit;
  readonly picked: Picked;
}

interface PointsProps {
  readonly title: string;
  readonly points: readonly string[];
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
}

function Points({ title, points, icon, tone }: PointsProps) {
  return (
    <View style={{ gap: SPACE.s, padding: SPACE.l }}>
      <Words weight="strong" heading>
        {title}
      </Words>
      {points.map((point, at) => (
        <OwnSide key={`${at} ${point}`} of={point}>
          <Marked size="body" {...{ icon, tone }} text={point} />
        </OwnSide>
      ))}
    </View>
  );
}

/** Which CV is gone. The line on the proposed one stays after another pick, as on the computer. */
function MissingCv({ fit, picked }: Pick<FitProps, "fit" | "picked">) {
  const { t } = useTranslation();
  const none = fit.cvs.length === 0;
  const isChosen = choiceOf(fit, picked).cv !== undefined;
  const isOwnPick = picked.cv !== undefined && picked.cv !== fit.proposed;
  if (!isChosen && (fit.removed === undefined || isOwnPick))
    return <Said>{none ? t("job.fit.pickedLast") : t("fit.pickedGone")}</Said>;
  if (fit.removed === undefined) return null;
  const gone = { cv: isolated(fit.removed) };
  return <Said>{none ? t("job.fit.noneLeft", gone) : t("fit.proposedGone", gone)}</Said>;
}

/** The person's CVs, with the one the agent proposes and its reasons. */
function CvPick({ open, off, fit, picked }: FitProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { cv: chosen } = choiceOf(fit, picked);
  const proposed = fit.cvs.find(({ id }) => id === fit.proposed);
  return (
    <Card>
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Marked {...needMark("fit")} text={needWords(t, "fit")} state />
        <MissingCv {...{ fit, picked }} />
        {fit.cvs.length === 0 ? (
          <AddCv />
        ) : (
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("fit.cv")}
            style={{ gap: SPACE.s }}
          >
            {fit.cvs.map(({ id, name, language: code, title }) => (
              <Option
                key={id}
                label={name}
                note={joined(
                  [
                    ...(id === fit.proposed ? [t("fit.proposed")] : []),
                    nameOfLanguage(code, language) ?? code,
                    ...(title === "" ? [] : [title]),
                  ],
                  language,
                )}
                chosen={id === chosen}
                disabled={off}
                onChoose={() => open.pick({ cv: id })}
              />
            ))}
          </View>
        )}
      </View>
      {proposed === undefined || fit.reasons.length === 0 ? null : (
        <Points
          title={t("fit.why", { cv: isolated(proposed.name) })}
          points={fit.reasons}
          icon={Check}
          tone="inkMuted"
        />
      )}
    </Card>
  );
}

/** The language the agent writes the answers in, which opens the list of all of them. */
function LanguageRow({ job, off, fit, picked }: FitProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const { language: code } = choiceOf(fit, picked);
  return (
    <Card title={t("fit.language")} note={t("fit.languageHelp")}>
      <LinkRow
        label={nameOfLanguage(code, language) ?? code}
        note={code === fit.language ? t("fit.postingLanguage") : undefined}
        hint={t("fit.languageHelp")}
        disabled={off}
        onPress={() => navigation.navigate("languages", { application: job.application })}
      />
    </Card>
  );
}

/** Tailor and fill with what the person picked, or Skip, which asks first: only the computer brings
 * the application back. */
function Answer({ job: { application }, open, off, fit, picked }: FitProps) {
  const { t } = useTranslation();
  const [skipping, setSkipping] = useState(false);
  const { cv, language } = choiceOf(fit, picked);
  const tailor = () => {
    if (cv !== undefined)
      void open.press({ name: "chooseCv", input: { application, cv, language } });
  };
  const skip = () => {
    setSkipping(false);
    void open.press({ name: "skipJob", input: application });
  };
  return (
    <View style={{ gap: SPACE.m }}>
      <Button
        kind="main"
        label={t("fit.tailor")}
        disabled={off || cv === undefined}
        onPress={tailor}
      />
      <Button label={t("fit.skip")} disabled={off} onPress={() => setSkipping(true)} />
      {skipping ? (
        <Question
          title={t("job.skip.ask")}
          off={off}
          help={t("job.skip.help")}
          yes={t("fit.skip")}
          onYes={skip}
          onNo={() => setSkipping(false)}
        />
      ) : null}
    </View>
  );
}

/** Which CV goes to this job and in which language the agent applies, and how the person fits it. */
export function FitCard(props: FitProps) {
  const { t } = useTranslation();
  const { strengths, gaps } = props.fit;
  return (
    <>
      <CvPick {...props} />
      <LanguageRow {...props} />
      {strengths.length + gaps.length === 0 ? null : (
        <Card title={t("fit.title")}>
          {strengths.length === 0 ? null : (
            <Points title={t("fit.strengths")} points={strengths} icon={Plus} tone="success" />
          )}
          {gaps.length === 0 ? null : (
            <Points title={t("fit.gaps")} points={gaps} icon={Minus} tone="attention" />
          )}
        </Card>
      )}
      <Answer {...props} />
    </>
  );
}
