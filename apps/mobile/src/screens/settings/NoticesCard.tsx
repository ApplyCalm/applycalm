import type { TFunction } from "i18next";
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { Signed } from "../../parts/Signed.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import type { Notices, NoticesShown } from "../../notices/notices.ts";
import { settings } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";
import { QUIET_MS, useHeld } from "../../use.ts";

type Told = Exclude<NoticesShown, "starting" | "off" | "on">;

const words = (t: TFunction): Readonly<Record<Told, string>> => ({
  working: t("notices.working"),
  leaving: t("notices.leaving"),
  deleting: t("notices.deleting"),
  refused: t("notices.refused"),
  serverAway: t("notices.serverAway"),
  computerAway: t("notices.computerAway"),
  unreached: t("notices.unreached"),
  updateComputer: t("notices.updateComputer"),
  updatePhone: t("notices.updatePhone"),
  failed: t("notices.failed"),
});

/** Where another try can help, which the person asks for here. */
const TRIES: readonly NoticesShown[] = ["leaving", "serverAway", "unreached", "failed"];
/** What goes on now. */
const BUSY: readonly NoticesShown[] = ["working", "deleting"];
/** What holds without a fault, so its words stay quiet. */
const QUIET: readonly NoticesShown[] = ["leaving", "computerAway"];

function Line({ shown }: { readonly shown: Told }) {
  const said = words(useTranslation().t)[shown];
  if (BUSY.includes(shown)) return <Signed sign="busy">{said}</Signed>;
  if (!QUIET.includes(shown)) return <Signed sign="attention">{said}</Signed>;
  return (
    <Said size="meta" tone="inkMuted">
      {said}
    </Said>
  );
}

/** How far turning them on or off got, with the way on. */
function Standing({ of }: { readonly of: Notices }) {
  const { t } = useTranslation();
  const shown = useSyncExternalStore(of.listen, of.shown);
  const busy = BUSY.includes(shown);
  const slow = useHeld(busy, QUIET_MS);
  if (shown === "starting" || shown === "off" || shown === "on") return null;
  if (busy && !slow) return null;
  return (
    <Outside>
      <Line shown={shown} />
      {shown === "refused" ? (
        <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
      ) : null}
      {TRIES.includes(shown) ? <Button label={t("action.again")} onPress={of.again} /> : null}
    </Outside>
  );
}

/** Without a computer there is nothing to choose, and the server may still have the last phone ID. */
export function NoticesLeft({ of }: { readonly of: Notices }) {
  const shown = useSyncExternalStore(of.listen, of.shown);
  return shown === "leaving" || shown === "deleting" ? <Standing of={of} /> : null;
}

interface NoticesCardProps {
  readonly of: Notices;
  /** Whether the person wants them. */
  readonly on: boolean;
}

/** Whether notifications come while the app is closed, and whose servers they pass. */
export function NoticesCard({ of, on }: NoticesCardProps) {
  const { t } = useTranslation();
  const [kept, setKept] = useState(true);
  const turn = (wanted: boolean) =>
    void settings.choose({ notices: wanted }).then(
      () => setKept(true),
      () => setKept(false),
    );
  return (
    <View style={{ gap: SPACE.s }}>
      <Card note={t("notices.help")} stands={<Standing of={of} />}>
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
