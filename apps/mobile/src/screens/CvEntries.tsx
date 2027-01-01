import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { View } from "react-native";
import { addedEntry } from "../jobs/cv-draft.ts";
import { plain } from "@applycalm/core/phone-side/plain";
import type { Screens } from "../screens.ts";
import { useDraft } from "./cv/use-draft.ts";
import { SearchList } from "./SearchList.tsx";

/** The entries of My profile that the CV does not show yet. A press adds one at its end. */
export function CvEntries({ route, navigation }: NativeStackScreenProps<Screens, "cvEntries">) {
  const { draft, open } = useDraft(route.params.id, navigation);
  if (draft === undefined) return <View style={{ flex: 1 }} />;
  const others = draft.base.choices.filter(({ id }) => !draft.form.entries.includes(id));
  const found = (typed: string) =>
    others
      .filter(({ name, org }) => plain(`${name} ${org}`).includes(plain(typed)))
      .map(({ id, name, org }) => ({ id, label: name, note: org === "" ? undefined : org }));
  const pick = (id: string) => {
    open.write(addedEntry(draft, id));
    navigation.goBack();
  };
  return <SearchList {...{ found }} onPick={pick} />;
}
