// What a screen shows of the computer's applications while the computer cannot be reached.
import type { TFunction } from "i18next";
import Download from "lucide-react-native/icons/download";
import Unplug from "lucide-react-native/icons/unplug";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Words } from "../parts/Words.tsx";
import { link, SERVER_KNOWN } from "../phone.ts";
import { SPACE } from "../theme/tokens.ts";
import { useLink } from "../use.ts";
import { awayWords } from "./away-words.ts";
import { OpenStore, TailscaleSteps } from "./TailscaleSteps.tsx";

export function useAwayWords() {
  const { t } = useTranslation();
  const view = useLink();
  const { canMeet = false, tooOldForServer: tooOld = false } = view.state === "paired" ? view : {};
  return awayWords(t, { server: SERVER_KNOWN, canMeet, tooOld });
}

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

/** The same over a list, with what the person can check. */
export const OldList = ({ away }: { readonly away: boolean }) => (
  <OldBanner away={away} text={useAwayWords().short} />
);

interface AwayButtonsProps {
  /** A call is under way already. */
  readonly off?: boolean;
  /** Hears a press on Connect again. */
  readonly onAgain?: () => void;
}

/** What the person can do about a computer that the phone doesn't reach: call it at once, and open the
 * phone's settings, which the words beside it name. */
export function AwayButtons({ off = false, onAgain }: AwayButtonsProps) {
  const { t } = useTranslation();
  const again = () => {
    onAgain?.();
    link.front();
  };
  return (
    <>
      <Button kind="main" label={t("action.connectAgain")} disabled={off} onPress={again} />
      <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
    </>
  );
}

/** First what helps a person who has Tailscale, and then how another one gets it once they are home.
 * Nothing where the words on what to check don't name it. */
export function AwayOverTailscale() {
  const { t } = useTranslation();
  const { steps } = useAwayWords();
  if (!steps.includes("help")) return null;
  return (
    <View style={{ paddingTop: SPACE.m }}>
      <Card title={t("help.away")}>
        <View style={{ gap: SPACE.m, padding: SPACE.l }}>
          <Words>{t("help.tailscale.already")}</Words>
          <OpenStore />
        </View>
        <View style={{ gap: SPACE.m, padding: SPACE.l }}>
          <Words>{t("help.tailscale.later")}</Words>
          <Words tone="inkMuted">{t("help.tailscale.what")}</Words>
          <TailscaleSteps />
        </View>
      </Card>
    </View>
  );
}

export function Away() {
  const { t } = useTranslation();
  const { help } = useAwayWords();
  return (
    <Notice icon={Unplug} tone="attention" title={t("needs.away")} help={help} long>
      <AwayButtons />
      <AwayOverTailscale />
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
