import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Question } from "../parts/Question.tsx";

interface ClashProps {
  /** What happened, and how to keep what the person typed. */
  readonly text: string;
  readonly onTake: () => void;
}

/** Over a form the computer has another version of by now. It stays until the person chooses one of
 * the two, and asks before what they typed goes. */
export function Clash({ text, onTake }: ClashProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Banner icon={CircleAlert} tone="attention" text={text}>
        <Button
          label={t("clash.take")}
          onPress={() => {
            Keyboard.dismiss();
            setAsking(true);
          }}
        />
      </Banner>
      {asking ? (
        <Question
          danger
          title={t("clash.ask")}
          help={t("clash.help")}
          yes={t("clash.take")}
          onYes={() => {
            setAsking(false);
            onTake();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}
