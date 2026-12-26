import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";

/** Says in a row that the agent works on its application now. */
export function WorkingLine() {
  const { t } = useTranslation();
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Spinner before="small" />
      <Words size="small" weight="strong" tone="progress" fills={beside === "row"}>
        {t("announce.working")}
      </Words>
    </View>
  );
}
