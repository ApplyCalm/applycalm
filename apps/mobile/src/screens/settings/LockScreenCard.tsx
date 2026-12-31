import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { Signed } from "../../parts/Signed.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import type { LockScreen } from "../../lock-screen/lock-screen.ts";
import { settings } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";

interface LockScreenCardProps {
  readonly of: LockScreen;
  /** Whether the person wants it. */
  readonly on: boolean;
}

/** Whether the lock screen shows what the agent does and what waits, and who can read it there. */
export function LockScreenCard({ of, on }: LockScreenCardProps) {
  const { t } = useTranslation();
  const refused = useSyncExternalStore(of.listen, of.refused);
  const [kept, setKept] = useState(true);
  const turn = (lockScreen: boolean) =>
    void settings.choose({ lockScreen }).then(
      () => setKept(true),
      () => setKept(false),
    );
  return (
    <View style={{ gap: SPACE.s }}>
      <Card
        note={t("lockScreen.help")}
        stands={
          on && refused ? (
            <Outside>
              <Signed sign="attention">{t("lockScreen.refused")}</Signed>
              <Button
                label={t("action.phoneSettings")}
                onPress={() => void Linking.openSettings()}
              />
            </Outside>
          ) : null
        }
      >
        <View style={{ paddingHorizontal: SPACE.l, paddingVertical: SPACE.xs }}>
          <Toggle label={t("lockScreen.title")} on={on} onTurn={turn} />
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
