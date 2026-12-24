import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TextInput, View } from "react-native";
import { readCode } from "../link/code.ts";
import { thisPhone } from "../native/this-phone.ts";
import { Button } from "../parts/Button.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Words } from "../parts/Words.tsx";
import { link } from "../phone.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { CORNER, FACE, HAIRLINE, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";
import { useLink } from "../use.ts";
import { PairingFailed } from "./PairingFailed.tsx";
import { Pairing } from "./Pairing.tsx";
import { Scanner } from "./Scanner.tsx";

/** Pairs with the computer of the code in `text`, and says whether it was one. */
function pairWith(text: string): boolean {
  const invite = readCode(text);
  if (invite === undefined) return false;
  // The camera can see the same code again before it closes.
  if (link.view().state === "alone") link.pair(invite, thisPhone());
  return true;
}

interface CodeFieldProps {
  readonly value: string;
  readonly wrong: boolean;
  readonly onChange: (text: string) => void;
  readonly onSubmit: () => void;
}

function CodeField({ value, wrong, onChange, onSubmit }: CodeFieldProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const language = useLanguage();
  return (
    <TextInput
      accessibilityLabel={t("connect.field")}
      multiline
      // A code is one line, and the keyboard can cover the button.
      submitBehavior="blurAndSubmit"
      returnKeyType="go"
      onSubmitEditing={onSubmit}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect={false}
      spellCheck={false}
      value={value}
      onChangeText={onChange}
      style={{
        minHeight: TOUCH * 2,
        padding: SPACE.m,
        borderRadius: CORNER.control,
        borderWidth: HAIRLINE,
        borderColor: wrong ? colours.danger : colours.lineStrong,
        backgroundColor: colours.raised,
        color: colours.ink,
        fontFamily: FACE[language],
        fontSize: SIZE.body,
        textAlignVertical: "top",
        writingDirection: "ltr",
      }}
    />
  );
}

function CodeForm() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<"pasted" | "scanned">();
  const submit = () => setWrong(pairWith(text) ? undefined : "pasted");
  const wrongText = { pasted: t("connect.notCode"), scanned: t("connect.otherCode") };
  return (
    <Page>
      <Words>{t("connect.where")}</Words>
      <Scanner onCode={(code) => setWrong(pairWith(code) ? undefined : "scanned")} />
      {wrong === "scanned" ? <Said tone="danger">{wrongText.scanned}</Said> : null}
      <View style={{ gap: SPACE.m }}>
        <View style={{ gap: SPACE.xs }}>
          <Words weight="medium" heading>
            {t("connect.paste")}
          </Words>
          <Words size="small" tone="inkMuted">
            {t("connect.pasteHelp")}
          </Words>
        </View>
        <CodeField
          value={text}
          wrong={wrong === "pasted"}
          onChange={(next) => {
            setText(next);
            setWrong(undefined);
          }}
          onSubmit={submit}
        />
        {wrong === "pasted" ? <Said tone="danger">{wrongText.pasted}</Said> : null}
        <Button label={t("connect.submit")} disabled={text.trim() === ""} onPress={submit} />
      </View>
    </Page>
  );
}

/** Adds the computer: its code, then the wait for Allow there, or what went wrong. */
export function Connect() {
  const view = useLink();
  // Leaving the screen ends the pairing, so the computer does not go on asking about this phone.
  useEffect(() => () => link.stopPairing(), []);
  if (view.state === "pairing") return <Pairing digits={view.digits} />;
  if (view.state === "pairingFailed") return <PairingFailed why={view.why} />;
  return <CodeForm />;
}
