import { type NavigationAction, useNavigation, usePreventRemove } from "@react-navigation/native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import { joined } from "../../isolated.ts";
import { isChanged, type NewCvDraft } from "../../jobs/new-cv-draft.ts";
import { Question } from "../../parts/Question.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { changedNames } from "./review-words.ts";

interface LeavingReviewProps {
  readonly draft: NewCvDraft;
  readonly get: (name: string) => string;
  /** A press is under way, whose end leaves the screen by itself. */
  readonly off: boolean;
}

/** Names what the person changed and has not saved, before they leave the review by the way back. It
 * stays in the app, which the phone can close at any time. */
export function LeavingReview({ draft, get, off }: LeavingReviewProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState<NavigationAction>();
  usePreventRemove(isChanged(draft) && !off, ({ data }) => {
    Keyboard.dismiss();
    setLeaving(data.action);
  });
  if (leaving === undefined) return null;
  const names = joined(changedNames(t, draft, get), language);
  return (
    <Question
      title={t("newCv.review.leaveAsk")}
      help={t("newCv.review.leaveHelp", { names })}
      yes={t("newCv.review.leave")}
      onYes={() => {
        setLeaving(undefined);
        navigation.dispatch(leaving);
      }}
      onNo={() => setLeaving(undefined)}
    />
  );
}
