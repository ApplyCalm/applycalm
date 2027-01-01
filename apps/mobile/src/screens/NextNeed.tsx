import { useIsFocused } from "@react-navigation/native";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../parts/Card.tsx";
import { landing, newNeeds } from "../phone.ts";
import { useLink } from "../use.ts";
import { NeedRow } from "./NeedRow.tsx";
import { needAfter } from "@applycalm/core/phone-side/next-need";

interface NextNeedProps {
  /** The application the person is at, once the computer answered. */
  readonly after: PhoneJob | undefined;
  readonly onOpen: (application: string) => void;
}

/** The next application that waits for the person once this one does not, so they need not go back to
 * the list for it. */
export function NextNeed({ after, onOpen }: NextNeedProps) {
  const { t } = useTranslation();
  const view = useLink();
  const next = needAfter(view.state === "paired" ? view.waiting : undefined, after);
  const application = next?.application;
  // It comes where a card stood, so the second press of a double one there opens nothing.
  useEffect(() => {
    if (application !== undefined) landing.landed();
  }, [application]);
  const focused = useIsFocused();
  useEffect(
    () =>
      focused ? newNeeds.offers((waiting) => needAfter(waiting, after)?.application) : undefined,
    [after, focused],
  );
  if (next === undefined) return null;
  return (
    <View onStartShouldSetResponderCapture={landing.holds}>
      <Card title={t("job.next")}>
        <NeedRow need={next} onOpen={() => onOpen(next.application)} />
      </Card>
    </View>
  );
}
