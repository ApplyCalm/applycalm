import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, Platform, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Field } from "../../parts/Field.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Said } from "../../parts/Said.tsx";
import { useEndOfTyping, useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";

const PLAIN = { autoCapitalize: "none", autoCorrect: false, code: true } as const;
/** The keyboard for what goes in. On an iPhone the one with digits alone has no Done. */
const KEYS = {
  email: { ...PLAIN, keyboardType: "email-address" },
  addresses: { ...PLAIN, keyboardType: "url" },
  phone: Platform.select({
    ios: { ...PLAIN, keyboardType: "numbers-and-punctuation" },
    default: { ...PLAIN, keyboardType: "phone-pad" },
  } as const),
  digits: Platform.select({
    ios: { keyboardType: "numbers-and-punctuation" },
    default: { keyboardType: "numeric" },
  } as const),
} as const;
export type Keys = keyof typeof KEYS;
export type Fills = "name" | "email" | "tel";

interface TextPartProps {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  /** One line, whose keyboard ends the typing. */
  readonly short?: boolean;
  /** It stands in a card, where its words start with the card's others. */
  readonly inCard?: boolean;
  readonly maxLength?: number;
  /** What it is, where that is no text in a language. */
  readonly keys?: Keys;
  /** What the phone knows of the person that can fill it in. */
  readonly fills?: Fills;
  readonly editable: boolean;
  /** Why it cannot be saved like this. */
  readonly problem?: string | undefined;
  /** How often the person pressed Save while this was the first thing to mend. The page then moves
   * here, as Save stands far below. */
  readonly tries?: number;
  /** What the computer has now, where the person changed it too. */
  readonly theirs?: string | undefined;
  readonly onChange: (text: string) => void;
}

/** A pasted text can bring line breaks into a part that prints on one line. */
const onOneLine = (text: string) => text.replaceAll(/\s*[\r\n]+\s*/g, " ");

/** One text of the CV under its name, which the page keeps over the keyboard while it is typed. */
export function TextPart(props: TextPartProps) {
  const { label, hint, value, short = false, maxLength, editable, problem, theirs } = props;
  const { tries = 0, keys, fills, onChange, inCard = false } = props;
  const Around = inCard ? Fragment : Outside;
  const { t } = useTranslation();
  const { part, onLayout, brings, typing } = useOverKeyboard();
  const [typed, setTyped] = useState(false);
  useEndOfTyping(typing);
  useEffect(() => {
    if (tries > 0) brings();
  }, [tries, brings]);
  const turn = (on: boolean) => {
    setTyped(on);
    (on ? typing.onFocus : typing.onBlur)();
  };
  return (
    <View ref={part} collapsable={false} onLayout={onLayout} style={{ gap: SPACE.s }}>
      <Around>
        <Words size="small" weight="strong" tone="inkMuted">
          {label}
        </Words>
      </Around>
      <Field
        label={label}
        {...(keys === undefined ? {} : KEYS[keys])}
        {...(fills === undefined ? {} : { autoComplete: fills })}
        {...(hint === undefined ? {} : { accessibilityHint: hint })}
        {...(maxLength === undefined ? {} : { maxLength })}
        {...(short ? { onSubmit: () => Keyboard.dismiss(), enter: "done" as const } : {})}
        onPage={!inCard}
        short={short}
        editable={editable}
        value={value}
        wrong={problem !== undefined}
        onFocus={() => turn(true)}
        onBlur={() => turn(false)}
        onChange={(text) => onChange(short ? onOneLine(text) : text)}
      />
      {problem === undefined ? null : (
        <Around>
          <Said size="small" tone="danger">
            {problem}
          </Said>
        </Around>
      )}
      {hint === undefined || problem !== undefined ? null : (
        <Around>
          <Words size="meta" tone="inkMuted">
            {hint}
          </Words>
        </Around>
      )}
      {typed && !short ? (
        <Button label={t("job.cv.typed")} onPress={() => Keyboard.dismiss()} />
      ) : null}
      {theirs === undefined ? null : <Theirs text={theirs} />}
    </View>
  );
}

/** What the computer has of a part that the person changed here too. */
export function Theirs({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  return <Quoted onPage title={t("cvs.theirs")} text={text === "" ? t("cvs.theirsEmpty") : text} />;
}
