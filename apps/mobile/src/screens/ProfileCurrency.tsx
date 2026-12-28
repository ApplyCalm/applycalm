import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { currenciesWith } from "../currency-names.ts";
import { phoneCurrency } from "../native/this-phone.ts";
import { typing } from "../profile/form-draft.ts";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { useProfileForm } from "../use.ts";
import { SearchList } from "./SearchList.tsx";

const FORM = { kind: "preferences" } as const;

/** Every currency a salary can be in. */
export function ProfileCurrency({
  navigation,
}: NativeStackScreenProps<Screens, "profileCurrency">) {
  const language = useLanguage();
  const { draft, open } = useProfileForm(FORM);
  const over = draft === undefined;
  // The one it opened with and the one of the phone's region come first.
  const [first] = useState(() =>
    [draft?.fields["currency"], phoneCurrency()].flatMap((code) => (code ? [code] : [])),
  );
  const focused = useIsFocused();
  useEffect(() => {
    if (over && focused) navigation.goBack();
  }, [over, focused, navigation]);
  if (over) return <View style={{ flex: 1 }} />;
  const pick = (currency: string) => {
    open.write(typing(draft, { currency }));
    navigation.goBack();
  };
  return (
    <SearchList
      found={(typed) => currenciesWith(typed, language, first)}
      chosen={draft.fields["currency"] ?? ""}
      onPick={pick}
    />
  );
}
