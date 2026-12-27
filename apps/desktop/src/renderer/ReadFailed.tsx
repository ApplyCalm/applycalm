// What a page says in place of something it could not read, with the button that reads it again, as
// the phone's lists have it.
import { Button } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface ReadFailedProps {
  readonly words: string;
  /** Reads once more. It ends when the read does, also when that one failed too. */
  readonly again: () => Promise<void>;
  /** In a menu or a row of Settings, whose text is small. */
  readonly small?: boolean;
  readonly className?: string;
}

export function ReadFailed({ words, again, small = false, className = "" }: ReadFailedProps) {
  const { t } = useTranslation();
  const [reading, setReading] = useState(false);
  const press = async () => {
    setReading(true);
    try {
      await again();
    } finally {
      setReading(false);
    }
  };
  return (
    <div data-part="read-failed" className={`flex flex-col items-start gap-3 ${className}`}>
      <p role="alert" className={`${small ? "text-small" : "text-body"} text-danger`}>
        {words}
      </p>
      <Button
        size={small ? "small" : "usual"}
        icon={RotateCcw}
        aria-busy={reading}
        aria-disabled={reading}
        onClick={reading ? undefined : () => void press()}
      >
        {t("run.tryAgain")}
      </Button>
    </div>
  );
}
