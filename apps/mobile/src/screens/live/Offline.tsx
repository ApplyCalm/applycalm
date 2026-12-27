import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { link } from "../../phone.ts";
import { useColours } from "../../theme/look.tsx";
import { MOST, SPACE, TOUCH } from "../../theme/tokens.ts";

/** One slim line over a page from before the connection was lost, as the page needs the room. The
 * phone tries again by itself, and the button does so at once. */
export function Offline({ away }: { readonly away: boolean }) {
  const { t } = useTranslation();
  const colours = useColours();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.s,
        minHeight: TOUCH,
        paddingStart: SPACE.l,
        paddingEnd: SPACE.s,
        backgroundColor: colours.sunken,
      }}
    >
      <Spinner before="small" />
      <Said size="small" fills maxFontSizeMultiplier={MOST.bar}>
        {away ? t("live.old") : t("needs.calling")}
      </Said>
      {away ? (
        <Button
          kind="quiet"
          label={t("action.connectAgain")}
          maxFontSizeMultiplier={MOST.bar}
          onPress={() => link.front()}
        />
      ) : null}
    </View>
  );
}
