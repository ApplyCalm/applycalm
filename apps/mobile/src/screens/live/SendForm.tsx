import Send from "lucide-react-native/icons/send";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { HeldForm } from "../application/waits.ts";

interface SendFormProps {
  readonly form: HeldForm;
  readonly onSend: () => void;
  readonly onClose: () => void;
}

/** The form ApplyCalm held, and the person's own Send it. */
export function SendForm({ form: { site, ready }, onSend, onClose }: SendFormProps) {
  const { t } = useTranslation();
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      <Button
        kind="main"
        icon={Send}
        pointing
        label={t("feed.sendIt")}
        disabled={!ready}
        onPress={onSend}
      />
      <Button label={t("action.cancel")} onPress={onClose} />
    </View>
  );
  return (
    <>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
          <Words size="heading" weight="medium" heading>
            {t("live.heldTitle", { site })}
          </Words>
          <Words>{t("live.heldBody")}</Words>
          <Words tone="inkMuted">{t("live.heldStill")}</Words>
          {ready ? null : <Said>{t("feed.heldWaits")}</Said>}
        </View>
        {roomy ? null : buttons}
      </ScrollView>
      {roomy ? buttons : null}
    </>
  );
}
