import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import type { LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { Told as Outcome } from "@applycalm/core/phone-side/open-job";
import { Banner } from "../../parts/Banner.tsx";
import type { Colours } from "../../theme/tokens.ts";

/** Skip has a notice of its own in place of the cards. */
type Told = Exclude<Outcome, "skipped">;

interface Look {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly text: string;
}

const looks = (t: TFunction): Readonly<Record<Told, Look>> => ({
  changed: { icon: CircleAlert, tone: "attention", text: t("job.told.changed") },
  cvChanged: { icon: CircleAlert, tone: "attention", text: t("job.told.cvChanged") },
  cvAtWork: { icon: CircleAlert, tone: "attention", text: t("job.told.cvAtWork") },
  notTaken: { icon: CircleAlert, tone: "danger", text: t("job.told.notTaken") },
  lost: { icon: CircleAlert, tone: "attention", text: t("job.told.lost") },
  notArrived: { icon: CircleAlert, tone: "attention", text: t("job.told.notArrived") },
  answered: { icon: CircleCheck, tone: "success", text: t("job.told.answered") },
});

interface ToldProps {
  readonly told: Told;
  /** None for a press whose outcome is still being asked. */
  readonly onClose?: (() => void) | undefined;
}

/** What became of the person's last press, where the screen alone does not show it. */
export function ToldBanner({ told, onClose }: ToldProps) {
  const { t } = useTranslation();
  return <Banner {...looks(t)[told]} {...{ onClose }} />;
}
