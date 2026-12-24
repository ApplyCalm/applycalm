import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LucideIcon } from "lucide-react-native";
import Archive from "lucide-react-native/icons/archive";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import FilePen from "lucide-react-native/icons/file-pen";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { Screens } from "../../app.tsx";
import { isolated, joined } from "../../isolated.ts";
import { choiceOf, type Fit, type Picked } from "../../jobs/fit-choice.ts";
import { nameOfLanguage } from "../../language-names.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Question } from "../../parts/Question.tsx";
import { Rows } from "../../parts/Rows.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours, useLanguage } from "../../theme/look.tsx";
import { type Colours, OFF, SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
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
      <Words weight="medium" heading>
        {title}
      </Words>
      {points.map((point) => (
        <Marked key={point} size="body" {...{ icon, tone }} text={point} />
      ))}
    </View>
  );
}

/** The person's CVs, with the one the agent proposes and its reasons. */
function CvPick({ open, off, fit, picked }: FitProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { cv: chosen } = choiceOf(fit, picked);
  const proposed = fit.cvs.find(({ id }) => id === fit.proposed);
  const gone = { cv: isolated(fit.removed ?? "") };
  return (
    <Card title={t("fit.cv")}>
      {fit.removed === undefined ? null : (
        <View style={{ padding: SPACE.l }}>
          <Words>
            {fit.cvs.length === 0 ? t("job.fit.noneLeft", gone) : t("fit.proposedGone", gone)}
          </Words>
        </View>
      )}
      {fit.cvs.length === 0 ? null : (
        <View accessibilityRole="radiogroup" accessibilityLabel={t("fit.cv")}>
          <Rows>
            {fit.cvs.map(({ id, name, language: code, title }) => (
              <Choice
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
          </Rows>
        </View>
      )}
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
  const colours = useColours();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const { language: code } = choiceOf(fit, picked);
  return (
    <Card title={t("fit.language")}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t("fit.languageHelp")}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => navigation.navigate("languages", { application: job.application })}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE.m,
          padding: SPACE.l,
          backgroundColor: pressed ? colours.lit : colours.raised,
          opacity: off ? OFF : 1,
        })}
      >
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Words weight="medium">{nameOfLanguage(code, language) ?? code}</Words>
          {code === fit.language ? (
            <Words size="small" tone="inkMuted">
              {t("fit.postingLanguage")}
            </Words>
          ) : null}
        </View>
        <Icon icon={ChevronRight} pointing />
      </Pressable>
      <View style={{ padding: SPACE.l }}>
        <Words size="small" tone="inkMuted">
          {t("fit.languageHelp")}
        </Words>
      </View>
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
        icon={FilePen}
        label={t("fit.tailor")}
        disabled={off || cv === undefined}
        onPress={tailor}
      />
      <Button label={t("fit.skip")} disabled={off} onPress={() => setSkipping(true)} />
      {skipping ? (
        <Question
          title={t("job.skip.ask")}
          help={t("job.skip.help")}
          yes={t("fit.skip")}
          icon={Archive}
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
