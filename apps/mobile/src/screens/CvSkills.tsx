import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { skillsOf, typing } from "../jobs/cv-draft.ts";
import { Page } from "../parts/Page.tsx";
import type { Screens } from "../screens.ts";
import { OrderCard } from "./cv/OrderCard.tsx";
import { useDraft } from "./cv/use-draft.ts";

/** The skills of the CV's entries, in the order they print. The form's Save keeps the order. */
export function CvSkills({ route, navigation }: NativeStackScreenProps<Screens, "cvSkills">) {
  const { t } = useTranslation();
  const { draft, open, sending } = useDraft(route.params.id, navigation);
  if (draft === undefined) return <View style={{ flex: 1 }} />;
  return (
    <Page>
      <OrderCard
        rows={skillsOf(draft).map((skill) => ({ id: skill, name: skill }))}
        note={t("cvs.skillsHint")}
        none={t("cvs.noSkills")}
        off={sending !== undefined}
        onOrder={(skillOrder) => open.write(typing(draft, { skillOrder }))}
      />
    </Page>
  );
}
