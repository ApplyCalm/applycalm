import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { TailscaleSteps } from "../TailscaleSteps.tsx";
import { useAwayWords } from "../Unreached.tsx";

interface AnswerProps {
  readonly title: string;
  readonly help: string;
  /** What the person can do about it. */
  readonly children?: ReactNode;
}

const Answer = ({ title, help, children }: AnswerProps) => (
  <Card>
    <View style={{ gap: SPACE.s, padding: SPACE.l }}>
      <Words weight="strong" heading>
        {title}
      </Words>
      <Words tone="inkMuted">{help}</Words>
      {children}
    </View>
  </Card>
);

/** What a person asks once the phone does not do what they expect. */
export function HelpPage() {
  const { t } = useTranslation();
  const { howTo, steps } = useAwayWords();
  return (
    <Page>
      <Answer title={t("help.reach")} help={t("help.reachHelp")} />
      <Answer title={t("help.away")} help={howTo}>
        {steps.includes("howTo") ? <TailscaleSteps /> : null}
      </Answer>
      <Answer title={t("help.can")} help={t("help.canHelp")} />
      <Answer title={t("help.submit")} help={t("help.submitHelp")} />
      <Answer title={t("help.lost")} help={t("help.lostHelp")} />
    </Page>
  );
}
