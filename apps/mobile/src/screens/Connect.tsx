import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { readCode } from "@applycalm/core/phone-side/code";
import { thisPhone } from "../native/this-phone.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Words } from "../parts/Words.tsx";
import { link } from "../phone.ts";
import { SPACE } from "../theme/tokens.ts";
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

const Wrong = ({ children }: { readonly children: string }) => (
  <Outside>
    <Said tone="danger">{children}</Said>
  </Outside>
);

function CodeForm() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<"pasted" | "scanned">();
  const submit = () => setWrong(pairWith(text) ? undefined : "pasted");
  const wrongText = { pasted: t("connect.notCode"), scanned: t("connect.otherCode") };
  return (
    <Page>
      <Outside>
        <Words>{t("connect.where")}</Words>
      </Outside>
      <Scanner onCode={(code) => setWrong(pairWith(code) ? undefined : "scanned")} />
      {wrong === "scanned" ? <Wrong>{wrongText.scanned}</Wrong> : null}
      <View style={{ gap: SPACE.m }}>
        <Outside>
          <Words weight="strong" heading>
            {t("connect.paste")}
          </Words>
          <Words size="small" tone="inkMuted">
            {t("connect.pasteHelp")}
          </Words>
        </Outside>
        <Field
          label={t("connect.field")}
          placeholder={t("connect.pasteHere")}
          code
          onPage
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          value={text}
          wrong={wrong === "pasted"}
          onChange={(next) => {
            setText(next);
            setWrong(undefined);
          }}
          // A code is one line, and the keyboard can cover the button.
          onSubmit={submit}
        />
        {wrong === "pasted" ? <Wrong>{wrongText.pasted}</Wrong> : null}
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
