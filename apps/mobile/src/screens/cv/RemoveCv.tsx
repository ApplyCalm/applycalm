import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../../isolated.ts";
import type { OpenCv } from "../../jobs/open-cv.ts";
import { Button } from "../../parts/Button.tsx";
import { Question } from "../../parts/Question.tsx";

interface RemoveCvProps {
  /** The CV's name as it is saved. */
  readonly name: string;
  readonly open: OpenCv;
  readonly off: boolean;
}

/** The way to remove the CV, which asks first and says what stays. */
export function RemoveCv({ name, open, off }: RemoveCvProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        kind="danger"
        label={t("cvs.remove")}
        disabled={off}
        onPress={() => setAsking(true)}
      />
      {asking ? (
        <Question
          danger
          title={t("cvs.removeAsk", { name: isolated(name) })}
          help={t("cvs.removeHelp")}
          yes={t("cvs.removeNow")}
          onYes={() => {
            setAsking(false);
            void open.remove();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}
