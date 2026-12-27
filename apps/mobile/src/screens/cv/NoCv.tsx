import CircleAlert from "lucide-react-native/icons/circle-alert";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Notice } from "../../parts/Notice.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { type CvNow, useLink } from "../../use.ts";
import { Away } from "../Unreached.tsx";

interface GoneCvProps {
  /** The person removed it on this phone, and not on the computer. */
  readonly here?: boolean;
  readonly onBack: () => void;
}

/** The CV is gone, with the way back to the others. */
export function GoneCv({ here = false, onBack }: GoneCvProps) {
  const { t } = useTranslation();
  return (
    <Notice
      icon={CircleAlert}
      tone="attention"
      title={t("cvs.gone")}
      help={here ? t("cvs.goneHere") : t("cvs.goneHelp")}
    >
      <Button kind="main" label={t("cvs.back")} onPress={onBack} />
    </Notice>
  );
}

/** The computer is from before a phone could show its CVs. */
export function TooOld() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={MonitorUp}
      tone="attention"
      title={t("settings.updateComputer")}
      help={t("cvs.tooOld")}
    />
  );
}

interface NoCvProps {
  readonly now: CvNow;
  readonly onBack: () => void;
}

/** What stands in a CV's place until it is here, or why it is not. */
export function NoCv({ now: { end, trouble, open }, onBack }: NoCvProps) {
  const { t } = useTranslation();
  const view = useLink();
  if (end !== undefined) return <GoneCv here={end === "removed"} onBack={onBack} />;
  if (view.state === "paired" && view.connection === "away") return <Away />;
  if (trouble === "updateComputer") return <TooOld />;
  if (trouble !== undefined)
    return (
      <Notice
        icon={CircleAlert}
        tone="danger"
        title={t("cvs.notOpened")}
        help={t("cvs.failedHelp")}
      >
        <Button kind="main" label={t("action.again")} onPress={open.look} />
      </Notice>
    );
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("cvs.opening")}>
      <Spinner />
    </View>
  );
}
