import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { ApplicationRow } from "./ApplicationRow.tsx";

interface WorkingRowProps {
  readonly of: Parameters<typeof ApplicationRow>[0]["of"];
  /** Whether the agent works on it now. */
  readonly working: boolean;
}

/** An application at work that waits for nothing. */
export function WorkingRow({ of, working }: WorkingRowProps) {
  const { t } = useTranslation();
  const beside = useBeside();
  return (
    <ApplicationRow of={of}>
      {working ? (
        <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
          <Spinner before="small" />
          <Words size="small" weight="strong" tone="progress" fills={beside === "row"}>
            {t("announce.working")}
          </Words>
        </View>
      ) : null}
    </ApplicationRow>
  );
}
