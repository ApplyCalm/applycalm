import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, View } from "react-native";
import { Button } from "../parts/Button.tsx";
import { Page } from "../parts/Page.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { link } from "../phone.ts";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE } from "../theme/tokens.ts";

/** The six digits in two halves, from left to right in every language. */
function Digits({ digits }: { readonly digits: string }) {
  const { t } = useTranslation();
  const colours = useColours();
  return (
    <View
      accessible
      accessibilityLabel={t("pairing.digits", { digits: Array.from(digits).join(" ") })}
      style={{
        direction: "ltr",
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        columnGap: SPACE.l,
        paddingVertical: SPACE.xl,
        paddingHorizontal: SPACE.l,
        borderRadius: CORNER.card,
        borderWidth: HAIRLINE,
        borderColor: colours.line,
        backgroundColor: colours.raised,
      }}
    >
      <Words size="digits" weight="medium">
        {digits.slice(0, 3)}
      </Words>
      <Words size="digits" weight="medium">
        {digits.slice(3)}
      </Words>
    </View>
  );
}

/** The phone looks for the computer, and then waits for the person to press Allow there. */
export function Pairing({ digits }: { readonly digits: string | undefined }) {
  const { t } = useTranslation();
  const beside = useBeside();
  const waiting = digits !== undefined;
  const title = waiting ? t("pairing.waitingTitle") : t("pairing.callingTitle");
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);
  return (
    <Page>
      <View style={{ gap: SPACE.s }}>
        <Words size="title" weight="medium" heading>
          {title}
        </Words>
        {waiting ? null : <Words tone="inkMuted">{t("pairing.calling")}</Words>}
      </View>
      {waiting ? (
        <>
          <Digits digits={digits} />
          <Words>{t("pairing.waiting")}</Words>
        </>
      ) : null}
      <View
        style={{
          flexDirection: beside,
          alignItems: beside === "row" ? "center" : "flex-start",
          gap: SPACE.m,
        }}
      >
        <Spinner />
        {waiting ? (
          <Words size="small" tone="inkMuted">
            {t("pairing.forAllow")}
          </Words>
        ) : null}
      </View>
      <Button label={t("action.cancel")} onPress={() => link.stopPairing()} />
    </Page>
  );
}
