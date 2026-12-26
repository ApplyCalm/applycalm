import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import { type ComponentProps, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { StartLink, type StartTold } from "../../jobs/start-link.ts";
import { Button } from "../../parts/Button.tsx";
import { Field } from "../../parts/Field.tsx";
import { PasteButton } from "../../parts/PasteButton.tsx";
import { Said } from "../../parts/Said.tsx";
import { SheetForm } from "../../parts/SheetForm.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import type { Screens } from "../../screens.ts";
import { useBeside } from "../../theme/look.tsx";
import { type Colours, MOST, SIZE } from "../../theme/tokens.ts";
import { QUIET_MS, useHeld, useIsHere, useOffline } from "../../use.ts";

interface Answer {
  readonly text: string;
  readonly tone: keyof Colours;
}

/** What the sheet says once a press opened no application. */
const answers = (t: TFunction): Readonly<Record<StartTold["kind"], Answer>> => ({
  notLink: { text: t("start.notLink"), tone: "danger" },
  noLinkCopied: { text: t("start.noLinkCopied"), tone: "attention" },
  already: { text: t("start.already"), tone: "ink" },
  refused: { text: t("start.refused"), tone: "danger" },
  unsure: { text: t("start.unsure"), tone: "attention" },
  updateComputer: { text: t("start.tooOld"), tone: "attention" },
});

/** The way to the application the link has or got. Nothing opens over what the person went on to
 * after they closed the sheet. */
function useOpens(onClose: () => void) {
  const { navigate } = useNavigation<NativeStackNavigationProp<Screens>>();
  const isHere = useIsHere();
  return (application: string) => {
    if (!isHere()) return;
    onClose();
    navigate("application", { application });
  };
}

type LinkFieldProps = Pick<
  ComponentProps<typeof Field>,
  "value" | "editable" | "wrong" | "onChange" | "onSubmit"
>;

/** The one field, for a link as it is. The keyboard corrects nothing in it. */
function LinkField(props: LinkFieldProps) {
  const { t } = useTranslation();
  return (
    <Field
      {...props}
      label={t("start.field")}
      placeholder={t("start.field")}
      code
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      keyboardType="url"
    />
  );
}

/** What a link is for. It grows no larger than the title over it. */
function Help() {
  const { t } = useTranslation();
  return (
    <Words tone="inkMuted" maxFontSizeMultiplier={(SIZE.heading * MOST.title) / SIZE.body}>
      {t("start.help")}
    </Words>
  );
}

interface ToldProps {
  readonly told: StartTold | undefined;
  readonly slow: boolean;
  readonly offline: boolean;
}

/** What became of the link, under the field. */
function Told({ told, slow, offline }: ToldProps) {
  const { t } = useTranslation();
  if (slow) return <Said tone="inkMuted">{t("start.sending")}</Said>;
  const said = told === undefined ? undefined : answers(t)[told.kind];
  return (
    <>
      {said === undefined ? null : <Said tone={said.tone}>{said.text}</Said>}
      {/* An answer from before does not say why Start is off now. */}
      {offline && told?.kind !== "already" ? (
        <Said tone="attention">{t("start.offline")}</Said>
      ) : null}
    </>
  );
}

/** Starts an application from one link, or says why it did not. */
export function StartForm({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation();
  const [start] = useState(() => new StartLink(link));
  const { sending, told } = useSyncExternalStore(start.listen, start.shown);
  const [text, setText] = useState("");
  const slow = useHeld(sending, QUIET_MS);
  const offline = useOffline();
  const opens = useOpens(onClose);
  // Huge text would push the field and Paste out of sight.
  const helpFirst = useBeside() === "row";
  const off = sending || offline || text.trim() === "";
  const sends = async () => {
    const application = off ? undefined : await start.send(text);
    if (application !== undefined) opens(application);
  };
  return (
    <SheetForm
      buttons={
        <>
          {told?.kind === "already" ? (
            <Button kind="main" label={t("start.openIt")} onPress={() => opens(told.application)} />
          ) : (
            <Button
              kind="main"
              label={t("start.submit")}
              disabled={off}
              onPress={() => void sends()}
            />
          )}
          <Button label={t("action.cancel")} onPress={onClose} />
        </>
      }
    >
      <SheetTitle>{t("start.title")}</SheetTitle>
      {helpFirst ? <Help /> : null}
      <LinkField
        value={text}
        editable={!sending}
        wrong={told?.kind === "notLink"}
        onChange={(next) => {
          setText(next);
          start.typed();
        }}
        onSubmit={() => void sends()}
      />
      <PasteButton
        help={t("start.pasteHelp")}
        onPaste={(copied) => {
          const pasted = start.pasted(copied);
          if (pasted !== undefined) setText(pasted);
        }}
      />
      <Told told={told} slow={slow} offline={offline && !sending} />
      {helpFirst ? null : <Help />}
    </SheetForm>
  );
}
