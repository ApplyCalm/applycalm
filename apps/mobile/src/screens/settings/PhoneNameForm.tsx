import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Field } from "../../parts/Field.tsx";
import { Said } from "../../parts/Said.tsx";
import { SheetForm } from "../../parts/SheetForm.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { MOST_LETTERS } from "@applycalm/core/phone-link/phone-name";
import { keepsName, type NameEnd } from "../../settings/phone-name.ts";
import { useIsHere, useOffline } from "../../use.ts";

type NotSaved = Exclude<NameEnd, "saved">;
const why = (t: TFunction): Readonly<Record<NotSaved, string>> => ({
  notName: t("settings.phoneNot"),
  refused: t("settings.phoneRefused"),
  unsure: t("settings.phoneUnsure"),
});

interface PhoneNameFormProps {
  readonly name: string;
  readonly onClose: () => void;
}

/** Asks for this phone's new name. It closes once the computer has it. */
export function PhoneNameForm({ name, onClose }: PhoneNameFormProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(name);
  const [saving, setSaving] = useState(false);
  const [end, setEnd] = useState<NotSaved>();
  const offline = useOffline();
  const isHere = useIsHere();
  const off = saving || offline || text.trim() === "";
  const saves = async () => {
    if (off) return;
    if (text.trim() === name) {
      onClose();
      return;
    }
    setSaving(true);
    const came = await keepsName(link, text);
    if (!isHere()) return;
    setSaving(false);
    if (came === "saved") onClose();
    else setEnd(came);
  };
  return (
    <SheetForm
      buttons={
        <>
          <Button
            kind="main"
            label={t("settings.save")}
            disabled={off}
            onPress={() => void saves()}
          />
          <Button label={t("action.cancel")} onPress={onClose} />
        </>
      }
    >
      <SheetTitle>{t("settings.phone")}</SheetTitle>
      <Words tone="inkMuted">{t("settings.phoneHelp")}</Words>
      <Field
        label={t("settings.phone")}
        short
        autoFocus
        maxLength={MOST_LETTERS}
        editable={!saving}
        value={text}
        wrong={end === "notName"}
        onChange={(next) => {
          setText(next);
          setEnd(undefined);
        }}
        onSubmit={() => void saves()}
      />
      {end === undefined ? null : <Said tone="danger">{why(t)[end]}</Said>}
      {offline && end === undefined ? (
        <Said tone="attention">{t("settings.phoneUnsure")}</Said>
      ) : null}
    </SheetForm>
  );
}
