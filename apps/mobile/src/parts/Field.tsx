import { TextInput, type TextInputProps } from "react-native";
import { faceLanguage } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { CORNER, FACE, HAIRLINE, OFF, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";

interface FieldProps extends Pick<
  TextInputProps,
  | "accessibilityHint"
  | "autoCapitalize"
  | "autoCorrect"
  | "editable"
  | "maxLength"
  | "onBlur"
  | "onFocus"
  | "spellCheck"
  | "value"
> {
  readonly label: string;
  readonly onChange: (text: string) => void;
  readonly wrong?: boolean;
  /** What the keyboard's own button does, for a text of one line. */
  readonly onSubmit?: () => void;
  /** A code, which is read from left to right in every language. */
  readonly code?: boolean;
}

/** A field for a text of any length, which grows with it. */
export function Field(props: FieldProps) {
  const { label, onChange, wrong = false, onSubmit, code = false, ...input } = props;
  const colours = useColours();
  const language = faceLanguage(input.value, useLanguage());
  return (
    <TextInput
      {...input}
      {...(onSubmit === undefined
        ? {}
        : { submitBehavior: "blurAndSubmit", returnKeyType: "go", onSubmitEditing: onSubmit })}
      accessibilityLabel={label}
      multiline
      autoComplete="off"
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
        writingDirection: code ? "ltr" : "auto",
        opacity: input.editable === false ? OFF : 1,
      }}
    />
  );
}
