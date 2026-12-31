import type { TFunction } from "i18next";
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { Signed } from "../../parts/Signed.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { openNoticeSettings } from "../../native/notice-settings.ts";
import type { Notices, NoticesShown } from "../../notices/notices.ts";
import { link, settings } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";

type Told = Exclude<NoticesShown, "starting" | "off" | "on">;

const APPLE = Platform.OS === "ios";
const words = (t: TFunction): Readonly<Record<Told, string>> => ({
  working: t("notices.working"),
  leaving: t("notices.leaving"),
  deleting: t("notices.deleting"),
  updateToLeave: t("notices.updateToLeave"),
  refused: t("notices.refused"),
  noGoogle: t("notices.noGoogle"),
  systemAway: APPLE ? t("notices.appleAway") : t("notices.googleAway"),
  serverAway: t("notices.serverAway"),
  computerAway: t("notices.computerAway"),
  unreached: t("notices.unreached"),
  updateComputer: t("notices.updateComputer"),
  updatePhone: t("notices.updatePhone"),
  // Only an iPhone keeps its safe closed while it is locked.
  failed: APPLE ? t("notices.failed") : t("notices.failedAndroid"),
});

/** Where another try can help, which the person asks for here. */
const TRIES: readonly NoticesShown[] = [
  "leaving",
  "noGoogle",
  "systemAway",
  "serverAway",
  "unreached",
  "failed",
];
/** What goes on since the person pressed something, so it shows at once. */
const BUSY: readonly NoticesShown[] = ["working", "deleting"];
/** What holds without a fault, so its words stay quiet. */
const QUIET: readonly NoticesShown[] = ["leaving", "computerAway"];

function Line({ shown }: { readonly shown: Told }) {
  const said = words(useTranslation().t)[shown];
  if (BUSY.includes(shown)) return <Signed sign="busy">{said}</Signed>;
  if (!QUIET.includes(shown)) return <Signed sign="attention">{said}</Signed>;
  return <Said size="meta">{said}</Said>;
}

/** How far turning them on or off got, with the way on. It stands alone where the phone has no
 * computer, as the server may still have the phone's ID then. */
export function NoticesStanding({ of }: { readonly of: Notices }) {
  const { t } = useTranslation();
  const shown = useSyncExternalStore(of.listen, of.shown);
  if (shown === "starting" || shown === "off" || shown === "on") return null;
  return (
    <Outside>
      <Line shown={shown} />
      {shown === "refused" ? (
        <Button label={t("action.phoneSettings")} onPress={() => void openNoticeSettings()} />
      ) : null}
      {TRIES.includes(shown) ? <Button label={t("action.again")} onPress={of.again} /> : null}
    </Outside>
  );
}

interface NoticesCardProps {
  readonly of: Notices;
  /** Whether the person wants them from the phone's computer. */
  readonly on: boolean;
}

/** Whether notifications come while the app is closed, and whose servers they pass. */
export function NoticesCard({ of, on }: NoticesCardProps) {
  const { t } = useTranslation();
  const help = APPLE ? t("notices.help") : t("notices.helpGoogle");
  const [kept, setKept] = useState(true);
  const turn = (wanted: boolean) =>
    void settings.choose({ notices: wanted ? (link.computer() ?? null) : null }).then(
      () => setKept(true),
      () => setKept(false),
    );
  return (
    <View style={{ gap: SPACE.s }}>
      <Card note={help} stands={<NoticesStanding of={of} />}>
        <View style={{ paddingHorizontal: SPACE.l, paddingVertical: SPACE.xs }}>
          <Toggle label={t("notices.title")} on={on} onTurn={turn} />
        </View>
      </Card>
      {kept ? null : (
        <Outside>
          <Said tone="danger">{t("settings.notSaved")}</Said>
        </Outside>
      )}
    </View>
  );
}
