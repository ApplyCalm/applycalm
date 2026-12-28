import { TextInput, type TextInputProps } from "react-native";
import { useColours, useDirection } from "../theme/look.tsx";
import { CORNER, HAIRLINE, OFF, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";

interface FieldProps extends Pick<
  TextInputProps,
  | "accessibilityHint"
  | "autoCapitalize"
  | "autoComplete"
  | "autoCorrect"
  | "autoFocus"
  | "editable"
  | "keyboardType"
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
  /** What that button says: that it sends the text, unless it only puts the keyboard away. */
  readonly enter?: "go" | "done";
  /** A code or an address, which is read from left to right in every language. */
  readonly code?: boolean;
  /** For a name, which takes one line. */
  readonly short?: boolean;
  /** It stands on the page itself, and the others on a card. */
  readonly onPage?: boolean;
}

/** A field for a text of any length, which grows with it. */
export function Field(props: FieldProps) {
  const { label, onChange, wrong = false, onSubmit, enter = "go", ...rest } = props;
  const { code = false, short = false, onPage = false, ...input } = rest;
  const colours = useColours();
  const direction = useDirection();
  return (
    <TextInput
      autoComplete="off"
      {...input}
      {...(onSubmit === undefined
        ? {}
        : { submitBehavior: "blurAndSubmit", returnKeyType: enter, onSubmitEditing: onSubmit })}
      accessibilityLabel={label}
      multiline
      // An iPhone moves the page to the caret only for a field that does not scroll by itself.
      scrollEnabled={false}
      placeholderTextColor={colours.inkMuted}
      onChangeText={onChange}
      style={{
        minHeight: short ? TOUCH : TOUCH * 2,
        padding: SPACE.m,
        borderRadius: CORNER.control,
        borderWidth: HAIRLINE,
        borderColor: wrong ? colours.danger : colours.lineStrong,
        backgroundColor: onPage ? colours.raised : colours.sunken,
        color: colours.ink,
        fontSize: SIZE.body,
        textAlignVertical: "top",
        // The words that say what goes in are in the language of the app.
        writingDirection: input.value === "" ? direction : code ? "ltr" : "auto",
        opacity: input.editable === false ? OFF : 1,
      }}
    />
  );
}
