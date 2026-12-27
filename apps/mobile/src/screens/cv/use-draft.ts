import { useEffect } from "react";
import { useCv } from "../../use.ts";

interface Leaves {
  readonly isFocused: () => boolean;
  readonly goBack: () => void;
}

/** The form the person has open on a CV. A screen that shows a part of it closes once the form is
 * saved or dropped, or the CV is gone. */
export function useDraft(id: string, navigation: Leaves) {
  const now = useCv(id);
  const over = now.draft === undefined;
  useEffect(() => {
    if (over && navigation.isFocused()) navigation.goBack();
  }, [over, navigation]);
  return now;
}
