import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import type { Box } from "../../live/page-shown.ts";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";

interface PageMessageProps {
  readonly box: Box;
  /** The site of the page that shows it. */
  readonly site: string;
  /** Whether an answer can go now. */
  readonly ready: boolean;
  readonly onAnswer: (ok: boolean) => void;
}

/** The page's own message, whose words are the site's and not the app's. */
export function PageMessage({ box, site, ready, onAnswer }: PageMessageProps) {
  const { t } = useTranslation();
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      <Button label={t("action.ok")} disabled={!ready} onPress={() => onAnswer(true)} />
      {box.kind === "confirm" ? (
        <Button label={t("action.cancel")} disabled={!ready} onPress={() => onAnswer(false)} />
      ) : null}
    </View>
  );
  return (
    <>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
          <Words size="heading" weight="medium" heading>
            {t("live.message", { site })}
          </Words>
          <Said>{box.message}</Said>
        </View>
        {roomy ? null : buttons}
      </ScrollView>
      {roomy ? buttons : null}
    </>
  );
}
