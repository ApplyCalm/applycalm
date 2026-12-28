import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import { joined } from "../isolated.ts";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { profileDesk } from "../phone.ts";
import { type FormDraft, isChanged } from "../profile/form-draft.ts";
import { type FormOf, readForm } from "../profile/forms.ts";
import type { Screens } from "../screens.ts";
import { useBeside, useLanguage } from "../theme/look.tsx";
import { type FormNow, useProfileForm } from "../use.ts";
import { Leaving } from "./Leaving.tsx";
import { saveWords } from "./profile/form-words.ts";
import { FormFields } from "./profile/FormFields.tsx";
import { FormPinned } from "./profile/FormPinned.tsx";
import { GoneRow, NoProfile } from "./profile/NoProfile.tsx";
import { KeepOut, RemoveRow } from "./profile/RowQuestions.tsx";

/** The job or the company over the fields of an entry. */
function Owner({ draft: { base } }: { readonly draft: FormDraft }) {
  const language = useLanguage();
  if (base.owner === undefined) return null;
  return (
    <Outside>
      <Words tone="inkMuted">{joined(base.owner.names, language)}</Words>
    </Outside>
  );
}

interface OpenedProps {
  readonly of: FormOf;
  readonly now: FormNow;
  readonly draft: FormDraft;
  readonly onAnew: () => void;
}

/** The form, with one Save for all of it and the way to remove its row at the foot. */
function Opened({ of, now, draft, onAnew }: OpenedProps) {
  const { t } = useTranslation();
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState(false);
  const { open, old, sending, end } = now;
  const { base, fields } = draft;
  // At huge text the line that names the fields scrolls with the page, which goes to that line.
  const clashes = useBeside() === "row" ? draft.clashes : 0;
  const read = readForm(of, base, fields);
  const problems = "problems" in read ? read.problems : {};
  const gone = end === "gone";
  const off = old || gone || sending !== undefined;
  // An entry the person now keeps out of CVs leaves those that show it.
  const cvs = of.kind === "entry" && fields["use"] !== "on" ? (base.removal?.cvs ?? []) : [];
  const save = () => {
    Keyboard.dismiss();
    setTries(tries + 1);
    if ("problems" in read) return;
    if (cvs.length > 0 && isChanged(draft)) setAsking(true);
    else void open.save();
  };
  return (
    <Page
      pinnedScrolls
      pinned={<FormPinned {...{ of, now, onAnew }} />}
      footer={<Button kind="main" label={saveWords(t, of.kind)} disabled={off} onPress={save} />}
    >
      <Leaving unsaved={isChanged(draft)} help={t("profile.dropHelp")} onDrop={open.drop} />
      <Owner draft={draft} />
      <FormFields
        {...{ of, draft, problems, tries, clashes }}
        off={sending !== undefined}
        write={open.write}
      />
      {base.removal === undefined ? null : (
        <RemoveRow
          kind={of.kind}
          removal={base.removal}
          off={off}
          onRemove={() => void open.remove()}
        />
      )}
      {asking && !off ? (
        <KeepOut
          name={fields["name"] ?? ""}
          cvs={cvs}
          onYes={() => {
            setAsking(false);
            void open.save(cvs);
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </Page>
  );
}

/** One form of My profile: of the contact facts or the preferences, or of a row, new or to change. */
export function ProfileForm({ route, navigation }: NativeStackScreenProps<Screens, "profileForm">) {
  const { of } = route.params;
  const now = useProfileForm(of);
  const { draft, end, trouble, open } = now;
  const over = end !== undefined && end !== "gone";
  const focused = useIsFocused();
  useEffect(() => {
    if (over && focused) navigation.goBack();
  }, [over, focused, navigation]);
  useEffect(() => () => profileDesk.close(open), [open]);
  if (over) return <View style={{ flex: 1 }} />;
  // What the person typed stays in sight once its row is gone, until they leave it.
  if (draft !== undefined && (end === undefined || isChanged(draft))) {
    const { anew } = now;
    const onAnew = () => {
      if (anew === undefined) return;
      open.startAnew();
      navigation.setParams({ of: anew });
    };
    return <Opened {...{ of, now, draft, onAnew }} />;
  }
  return (
    <Page>
      {end === "gone" ? (
        <GoneRow onBack={() => navigation.goBack()} />
      ) : (
        <NoProfile trouble={trouble} onAgain={open.look} />
      )}
    </Page>
  );
}
