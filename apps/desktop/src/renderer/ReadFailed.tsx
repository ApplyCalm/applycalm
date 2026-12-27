// What a page says in place of something it could not read, with the button that reads it again, as
// the phone's lists have it.
import { Button } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame/frame-data.ts";

interface ReadFailedProps {
  readonly words: string;
  /** Reads once more. It ends when the read does, and one that failed too leaves this in place. */
  readonly again: () => Promise<void>;
  /** In a menu or a row of Settings, whose text is small. */
  readonly small?: boolean;
  readonly className?: string;
}

export function ReadFailed({ words, again, small = false, className = "" }: ReadFailedProps) {
  const { t } = useTranslation();
  const { listFailed, readAgain } = useFrameData();
  const [reading, setReading] = useState(false);
  // How often the person's press read nothing either.
  const [failed, setFailed] = useState(0);
  const press = async () => {
    setReading(true);
    try {
      // What the sidebar could not read is read with it.
      await Promise.all([again(), listFailed === true ? readAgain?.() : undefined]);
    } catch (error) {
      // The words say that it failed again. The cause goes to the developer console.
      console.error(error);
    }
    // One that was read is on the page by now, in place of this.
    setFailed((times) => times + 1);
    setReading(false);
  };
  return (
    <div data-part="read-failed" className={`flex flex-col items-start gap-3 ${className}`}>
      {/* A new line each time, so a screen reader says it again. */}
      <p key={failed} role="alert" className={`${small ? "text-small" : "text-body"} text-danger`}>
        {failed === 0 ? words : t("run.failedAgain", { words })}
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
