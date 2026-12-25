import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isRightToLeft, type Language, LANGUAGE_NAMES, LANGUAGES } from "../../languages.ts";
import { fitsDirection } from "../../native/direction.ts";
import { phoneLanguage } from "../../native/this-phone.ts";
import { Card } from "../../parts/Card.tsx";
import { Page } from "../../parts/Page.tsx";
import { Question } from "../../parts/Question.tsx";
import { Said } from "../../parts/Said.tsx";
import { settings } from "../../phone.ts";
import type { Choices } from "../../settings/app-settings.ts";
import { useSettings } from "../../use.ts";
import { Choice } from "../Choice.tsx";

type Chosen = Choices["language"];
const shownFor = (chosen: Chosen): Language => (chosen === "system" ? phoneLanguage() : chosen);

/** The language, which says first that the app restarts when its screens have to turn around. */
export function LanguagePage() {
  const { t } = useTranslation();
  const { choices } = useSettings();
  const [kept, setKept] = useState(true);
  const [turning, setTurning] = useState<Chosen>();
  if (choices === undefined) return null;
  const chosen = choices.language;
  // The app itself starts again when the language it then has does not fit its screens (app.tsx).
  const choose = (next: Chosen) => {
    setTurning(undefined);
    void settings.choose({ language: next }).then(
      () => setKept(true),
      () => setKept(false),
    );
  };
  const press = (next: Chosen) => {
    if (next === chosen) return;
    if (fitsDirection(shownFor(next))) choose(next);
    else setTurning(next);
  };
  return (
    <Page>
      {kept ? null : <Said tone="danger">{t("settings.notSaved")}</Said>}
      <Card>
        <Choice
          label={t("settings.followPhone")}
          chosen={chosen === "system"}
          onChoose={() => press("system")}
        />
        {LANGUAGES.map((language) => (
          <Choice
            key={language}
            label={LANGUAGE_NAMES[language]}
            chosen={chosen === language}
            onChoose={() => press(language)}
          />
        ))}
      </Card>
      {turning === undefined ? null : (
        <Question
          title={t("settings.restartAsk")}
          help={
            isRightToLeft(shownFor(turning))
              ? t("settings.toRightToLeft")
              : t("settings.toLeftToRight")
          }
          yes={t("settings.restart")}
          onYes={() => choose(turning)}
          onNo={() => setTurning(undefined)}
        />
      )}
    </Page>
  );
}
