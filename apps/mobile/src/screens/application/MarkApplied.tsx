import CircleCheck from "lucide-react-native/icons/circle-check";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Question } from "../../parts/Question.tsx";
import type { CardOf } from "./card.ts";

/** For a form the person sent whose page did not say that it arrived. It asks first, as the
 * application's page closes with it. */
export function MarkApplied({ job: { application }, open, off }: CardOf) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const mark = () => {
    setAsking(false);
    void open.press({ name: "moveApplication", input: { application, status: "applied" } });
  };
  return (
    <>
      <Button label={t("workspace.markApplied")} disabled={off} onPress={() => setAsking(true)} />
      {asking ? (
        <Question
          title={t("job.applied.ask")}
          help={t("job.applied.help")}
          yes={t("workspace.markApplied")}
          icon={CircleCheck}
          onYes={mark}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}
