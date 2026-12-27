// What a screen shows of the computer's applications while the computer cannot be reached.
import type { TFunction } from "i18next";
import Download from "lucide-react-native/icons/download";
import Unplug from "lucide-react-native/icons/unplug";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import type { Connection } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { link } from "../phone.ts";

/** Over what is from before the connection was lost: `text` once the phone gave up for now. */
export function OldBanner({ away, text }: { readonly away: boolean; readonly text: string }) {
  const { t } = useTranslation();
  if (!away) return <Banner text={t("needs.calling")} />;
  return (
    <Banner icon={Unplug} tone="attention" text={text}>
      <Button label={t("action.connectAgain")} onPress={() => link.front()} />
    </Banner>
  );
}

export function Away() {
  const { t } = useTranslation();
  return (
    <Notice icon={Unplug} tone="attention" title={t("needs.away")} help={t("needs.awayHelp")}>
      <Button kind="main" label={t("action.connectAgain")} onPress={() => link.front()} />
      <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
    </Notice>
  );
}

type Outdated = Extract<Connection, "updatePhone" | "updateComputer">;

export const isOutdated = (connection: Connection): connection is Outdated =>
  connection === "updatePhone" || connection === "updateComputer";

const outdatedWords = (t: TFunction, app: Outdated) =>
  app === "updatePhone"
    ? ([t("failed.updatePhone"), t("failed.updatePhoneHelp")] as const)
    : ([t("failed.updateComputer"), t("failed.updateComputerHelp")] as const);

/** Over what the person typed, which has to stay in sight while one of the two apps is too old. */
export function OutdatedBanner({ app }: { readonly app: Outdated }) {
  const { t } = useTranslation();
  return (
    <Banner icon={Download} tone="attention" text={outdatedWords(t, app).join(". ")}>
      <Button label={t("action.again")} onPress={() => link.front()} />
    </Banner>
  );
}

export function OutdatedNotice({ app }: { readonly app: Outdated }) {
  const { t } = useTranslation();
  const [title, help] = outdatedWords(t, app);
  return (
    <Notice icon={Download} tone="attention" title={title} help={help}>
      <Button label={t("action.again")} onPress={() => link.front()} />
    </Notice>
  );
}
