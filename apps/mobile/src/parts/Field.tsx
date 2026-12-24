import { TextInput, type TextInputProps } from "react-native";
import { faceLanguage } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { CORNER, FACE, HAIRLINE, OFF, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";

interface FieldProps extends Pick<
  TextInputProps,
  | "accessibilityHint"
  | "autoCapitalize"
  | "autoCorrect"
  | "autoFocus"
  | "editable"
  | "maxLength"
  | "onBlur"
  | "onFocus"
  | "placeholder"
  | "spellCheck"
  | "value"
> {
  readonly label: string;
  readonly onChange: (text: string) => void;
  readonly wrong?: boolean;
  /** What the keyboard's own button does, for a text of one line. */
  readonly onSubmit?: () => void;
  /** A few words, as of a search, in a field of one line. */
  readonly short?: boolean;
  /** A code, which is read from left to right in every language. */
  readonly code?: boolean;
}

/** A field for a text of any length, which grows with it. */
export function Field(props: FieldProps) {
  const { label, onChange, wrong = false, onSubmit, short = false, code = false, ...input } = props;
  const colours = useColours();
  const language = faceLanguage(input.value, useLanguage());
  return (
    <TextInput
      {...input}
      {...(onSubmit === undefined
        ? {}
        : { submitBehavior: "blurAndSubmit", returnKeyType: "go", onSubmitEditing: onSubmit })}
      accessibilityLabel={label}
      multiline={!short}
      placeholderTextColor={colours.inkMuted}
      autoComplete="off"
      onChangeText={onChange}
      style={{
        minHeight: short ? TOUCH : TOUCH * 2,
        padding: SPACE.m,
        borderRadius: CORNER.control,
        borderWidth: HAIRLINE,
        borderColor: wrong ? colours.danger : colours.lineStrong,
        backgroundColor: colours.raised,
        color: colours.ink,
        fontFamily: FACE[language],
        fontSize: SIZE.body,
        textAlignVertical: short ? "center" : "top",
        writingDirection: code ? "ltr" : "auto",
        opacity: input.editable === false ? OFF : 1,
      }}
    />
  );
}
