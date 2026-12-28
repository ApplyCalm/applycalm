// What stands in the place of the profile, or of one of its forms, until it is here or why it is not.
import CircleAlert from "lucide-react-native/icons/circle-alert";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Notice } from "../../parts/Notice.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { type FormNow, useLink } from "../../use.ts";
import { Away, isOutdated, OutdatedNotice } from "../Unreached.tsx";

/** The row is gone, with the way back to the others. */
export function GoneRow({ onBack }: { readonly onBack: () => void }) {
  const { t } = useTranslation();
  return (
    <Notice
      icon={CircleAlert}
      tone="attention"
      title={t("profile.gone")}
      help={t("profile.goneHelp")}
    >
      <Button kind="main" label={t("profile.back")} onPress={onBack} />
    </Notice>
  );
}

interface NoProfileProps {
  readonly trouble: FormNow["trouble"];
  readonly onAgain: () => void;
  /** What stands there until it comes, in place of a turning mark. */
  readonly loading?: ReactNode;
}

export function NoProfile({ trouble, onAgain, loading }: NoProfileProps) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  if (isOutdated(connection)) return <OutdatedNotice app={connection} />;
  if (connection === "away") return <Away />;
  // The computer is from before a phone could show the profile.
  if (trouble === "updateComputer")
    return (
      <Notice
        icon={MonitorUp}
        tone="attention"
        title={t("settings.updateComputer")}
        help={t("profile.tooOld")}
      >
        <Button kind="main" label={t("action.again")} onPress={onAgain} />
      </Notice>
    );
  if (trouble !== undefined)
    return (
      <Notice
        icon={CircleAlert}
        tone="danger"
        title={t("profile.failed")}
        help={t("profile.failedHelp")}
      >
        <Button kind="main" label={t("action.again")} onPress={onAgain} />
      </Notice>
    );
  if (loading !== undefined) return loading;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("profile.loading")}>
      <Spinner />
    </View>
  );
}
