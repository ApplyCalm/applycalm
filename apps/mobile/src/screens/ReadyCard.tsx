import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Words } from "../parts/Words.tsx";
import type { Screens } from "../screens.ts";
import { SPACE } from "../theme/tokens.ts";
import { useJobTabs } from "../use.ts";
import { ApplicationRow, type RowTime } from "./ApplicationRow.tsx";
import type { Need } from "@applycalm/core/phone-side/needs";

interface ReadyCardProps {
  readonly need: Need;
  readonly time: RowTime | undefined;
}

/** An application whose form is filled in, with the way to read it and submit it. */
export function ReadyCard({ need, time }: ReadyCardProps) {
  const { t } = useTranslation();
  const { navigate } = useNavigation<NativeStackNavigationProp<Screens>>();
  const { application, company, role } = need;
  const hasPage = (useJobTabs(application)?.tabs.length ?? 0) > 0;
  return (
    <Card>
      <View>
        <ApplicationRow of={need} time={time} />
        <View style={{ gap: SPACE.l, padding: SPACE.l, paddingTop: 0 }}>
          <Words size="small" tone="inkMuted">
            {t("needs.readyHelp")}
          </Words>
          <Button
            kind="main"
            label={t("needs.review")}
            hint={role ?? company ?? t("needs.newApplication")}
            onPress={() => navigate(hasPage ? "live" : "application", { application })}
          />
        </View>
      </View>
    </Card>
  );
}
