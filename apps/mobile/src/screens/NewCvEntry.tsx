import { FIELD } from "@applycalm/core/import-fields";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import { joined } from "../isolated.ts";
import { entriesIn, fieldsIn, readDraft } from "../jobs/new-cv-draft.ts";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { useNewCv } from "../use.ts";
import { TextPart } from "./cv/TextPart.tsx";
import { entryName, problemWords } from "./new-cv/review-words.ts";

/** One entry of the review in the person's words. Each change stands in the review at once, and Save is
 * there. */
export function NewCvEntry({ route, navigation }: NativeStackScreenProps<Screens, "newCvEntry">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { draft, open, sending } = useNewCv();
  const { id } = route.params;
  const row = draft && entriesIn(draft.base.review).find(({ entry }) => entry.id === id);
  const focused = useIsFocused();
  const over = row === undefined;
  useEffect(() => {
    if (over && focused) navigation.goBack();
  }, [over, focused, navigation]);
  if (draft === undefined || row === undefined) return <View style={{ flex: 1 }} />;
  const values = fieldsIn(draft);
  const get = (name: string) => values[name] ?? "";
  const read = readDraft(draft);
  const problems = "problems" in read ? read.problems : {};
  const part = (name: string) => {
    const problem = problems[name];
    return {
      value: get(name),
      editable: sending === undefined && draft.base.saving !== true,
      problem: problem === undefined ? undefined : problemWords(t, problem, language),
      theirs: draft.theirs[name],
      onChange: (value: string) => open.write(name, value),
    };
  };
  const { entry, group } = row;
  const place = [group.role, group.org].filter((one) => one !== "");
  const done = () => {
    Keyboard.dismiss();
    navigation.goBack();
  };
  return (
    <Page footer={<Button kind="main" label={t("job.cv.typed")} onPress={done} />}>
      <Outside>
        {entry.type === "role" ? (
          <Words size="title" weight="bold" heading>
            {entryName(t, row, get)}
          </Words>
        ) : null}
        {place.length === 0 ? null : <Words tone="inkMuted">{joined(place, language)}</Words>}
      </Outside>
      {entry.type === "role" ? null : (
        <TextPart short label={t("profile.name")} {...part(FIELD.entryName(id))} />
      )}
      <TextPart
        label={t("profile.text")}
        hint={t("newCv.review.linesHint")}
        {...part(FIELD.entryText(id))}
      />
      <TextPart
        label={t("profile.skills")}
        hint={t("profile.skillsHint")}
        {...part(FIELD.entrySkills(id))}
      />
    </Page>
  );
}
