import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Question } from "../../parts/Question.tsx";
import { Words } from "../../parts/Words.tsx";
import { link, settings } from "../../phone.ts";
import { useColours } from "../../theme/look.tsx";
import { SPACE, TOUCH } from "../../theme/tokens.ts";

interface ForgetProps {
  /** Whether the phone gets notifications while the app is closed, which end with it. */
  readonly notified: boolean;
}

async function forgets(notified: boolean): Promise<void> {
  // Else they would be on again if the person connects the same computer once more.
  if (notified) await settings.choose({ notices: null });
  await link.forget();
}

/** The way to forget the computer, which asks first. */
export function Forget({ notified }: ForgetProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Card>
        <Pressable
          accessibilityRole="button"
          onPress={() => setAsking(true)}
          style={({ pressed }) => ({
            minHeight: TOUCH,
            justifyContent: "center",
            paddingHorizontal: SPACE.l,
            paddingVertical: SPACE.m,
            backgroundColor: pressed ? colours.lit : undefined,
          })}
        >
          <Words tone="danger" centred>
            {t("settings.forget")}
          </Words>
        </Pressable>
      </Card>
      {asking ? (
        <Question
          danger
          title={t("settings.forgetAsk")}
          help={
            notified
              ? `${t("settings.forgetHelp")} ${t("notices.forget")}`
              : t("settings.forgetHelp")
          }
          yes={t("settings.forgetNow")}
          failed={failed ? t("settings.forgetFailed") : undefined}
          onYes={() => void forgets(notified).catch(() => setFailed(true))}
          onNo={() => {
            setAsking(false);
            setFailed(false);
          }}
        />
      ) : null}
    </>
  );
}
