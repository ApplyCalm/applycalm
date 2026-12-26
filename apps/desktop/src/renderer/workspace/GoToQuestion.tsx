import { Button, Icon } from "@applycalm/ui";
import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { useKept } from "./kept.ts";
import { focusAnswer } from "./QuestionCard.tsx";
import { closeSide, sides } from "./side-box.ts";

/** How much of Send must show before it counts as on the screen. */
const HALF = 0.5;

/** The Send of a waiting question. One of Yes or No alone has none, as its buttons are outlined. */
const SEND = 'button[type="submit"]';

/** Whether the Send of any waiting question is on the screen, in a feed scrolled or folded. */
function useSendShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const inView = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries)
          if (target.matches(SEND) && intersectionRatio >= HALF) inView.add(target);
          else inView.delete(target);
        setShown(inView.size > 0);
      },
      { threshold: HALF },
    );
    // An answer without a Send is watched in its place, so the outline goes once no Send is left.
    for (const answer of document.querySelectorAll('[data-part="answer"]'))
      observer.observe(answer.querySelector(SEND) ?? answer);
    return () => observer.disconnect();
    // After every render: once a question is answered, the next one waits on another card.
  });
  return shown;
}

/**
 * The header's way to the first waiting question. While a question's own Send is on the screen, that
 * is the main action, so this one is outlined. An open side chat covers it.
 */
export function GoToQuestion({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const onScreen = useSendShown();
  const [{ open }] = useKept(sides, application);
  const shown = onScreen && !open;
  const press = () => {
    // The question stands under an open side chat, and takes the keys once it shows.
    flushSync(() => closeSide(application));
    focusAnswer();
  };
  return (
    <Button
      kind={shown ? "quiet" : "main"}
      // As wide as the outlined one, or the change could wrap the header and move Send out of view.
      className={shown ? "" : "border border-transparent"}
      onClick={press}
    >
      <Icon icon={MessageCircleQuestion} className={shown ? "text-attention" : ""} />
      {t("workspace.goToQuestion")}
    </Button>
  );
}
