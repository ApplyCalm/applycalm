import { useIsFocused } from "@react-navigation/native";
import { useEffect } from "react";
import { useCv } from "../../use.ts";

interface Leaves {
  readonly goBack: () => void;
}

/** The form the person has open on a CV. A screen that shows a part of it closes once the form is
 * saved or dropped, or the CV is gone. */
export function useDraft(id: string, navigation: Leaves) {
  const now = useCv(id);
  const over = now.draft === undefined;
  const focused = useIsFocused();
  useEffect(() => {
    if (over && focused) navigation.goBack();
  }, [over, focused, navigation]);
  return now;
}
