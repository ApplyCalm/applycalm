import { usePreventRemove } from "@react-navigation/native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import { Question } from "../parts/Question.tsx";

interface LeavingProps {
  /** The form holds something that is not saved. */
  readonly unsaved: boolean;
  /** What the person would lose. */
  readonly help: string;
  readonly onDrop: () => void;
}

/** Asks before the way back drops what the person changed on a form. */
export function Leaving({ unsaved, help, onDrop }: LeavingProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  usePreventRemove(unsaved, () => {
    Keyboard.dismiss();
    setAsking(true);
  });
  if (!asking) return null;
  return (
    <Question
      danger
      title={t("cvs.dropAsk")}
      help={help}
      yes={t("cvs.drop")}
      onYes={() => {
        setAsking(false);
        onDrop();
      }}
      onNo={() => setAsking(false)}
    />
  );
}
