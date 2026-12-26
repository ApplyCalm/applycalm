import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";

interface AnswerProps {
  readonly title: string;
  readonly help: string;
}

const Answer = ({ title, help }: AnswerProps) => (
  <Card>
    <View style={{ gap: SPACE.s, padding: SPACE.l }}>
      <Words weight="strong" heading>
        {title}
      </Words>
      <Words tone="inkMuted">{help}</Words>
    </View>
  </Card>
);

/** What a person asks once the phone does not do what they expect. */
export function HelpPage() {
  const { t } = useTranslation();
  return (
    <Page>
      <Answer title={t("help.reach")} help={t("help.reachHelp")} />
      <Answer title={t("help.away")} help={t("help.awayHelp")} />
      <Answer title={t("help.can")} help={t("help.canHelp")} />
      <Answer title={t("help.submit")} help={t("help.submitHelp")} />
      <Answer title={t("help.lost")} help={t("help.lostHelp")} />
    </Page>
  );
}
