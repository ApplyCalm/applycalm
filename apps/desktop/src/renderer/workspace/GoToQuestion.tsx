import { Button, Icon } from "@applycalm/ui";
import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { useKept } from "./kept.ts";
import { focusAnswer } from "./QuestionCard.tsx";
import { closeSide, sides } from "./side-box.ts";

/** Whether the place for the waiting answer is on the screen, in a feed scrolled or folded. */
function useAnswerShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const answer = document.querySelector('[data-part="answer"]');
    if (!answer) return undefined;
    const observer = new IntersectionObserver((entries) =>
      setShown(entries.at(-1)?.isIntersecting === true),
    );
    observer.observe(answer);
    return () => observer.disconnect();
    // After every render: once a question is answered, the next one waits on another card.
  });
  return shown;
}

/**
 * The header's way to the waiting question. While the place for the answer is on the screen, its own
 * Send is the main action, so this one is outlined. An open side chat covers it.
 */
export function GoToQuestion({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const onScreen = useAnswerShown();
  const [{ open }] = useKept(sides, application);
  const shown = onScreen && !open;
  const press = () => {
    // The question stands under an open side chat, and takes the keys once it shows.
    flushSync(() => closeSide(application));
    focusAnswer();
  };
  return (
    <Button kind={shown ? "quiet" : "main"} onClick={press}>
      <Icon icon={MessageCircleQuestion} className={shown ? "text-attention" : ""} />
      {t("workspace.goToQuestion")}
    </Button>
  );
}
