import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { link } from "../../phone.ts";
import { useBeside, useColours } from "../../theme/look.tsx";
import { MOST, SPACE, TOUCH } from "../../theme/tokens.ts";

/** One slim line over a page from before the connection was lost, as the page needs the room. The
 * phone tries again by itself, and the button does so at once. */
export function Offline({ away }: { readonly away: boolean }) {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const again = away ? (
    <Button
      kind="quiet"
      label={t("action.connectAgain")}
      maxFontSizeMultiplier={MOST.bar}
      onPress={() => link.front()}
    />
  ) : null;
  return (
    <View
      style={{
        minHeight: TOUCH,
        // At large text the button goes under the words, as there is no room for both.
        flexDirection: beside,
        alignItems: beside === "row" ? "center" : "stretch",
        paddingStart: SPACE.l,
        paddingEnd: SPACE.s,
        backgroundColor: colours.sunken,
      }}
    >
      <View
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexDirection: "row",
          gap: SPACE.s,
          paddingVertical: SPACE.s,
        }}
      >
        <Spinner before="small" />
        <Said size="small" fills maxFontSizeMultiplier={MOST.bar}>
          {away ? t("live.old") : t("needs.calling")}
        </Said>
      </View>
      {again === null ? null : (
        <View style={{ justifyContent: "center", marginStart: beside === "row" ? SPACE.l : 0 }}>
          {again}
        </View>
      )}
    </View>
  );
}
