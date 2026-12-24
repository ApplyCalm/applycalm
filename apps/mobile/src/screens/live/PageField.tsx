import { type ComponentRef, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, Platform, TextInput } from "react-native";
import type { LivePage } from "../../live/live-page.ts";

interface PageFieldProps {
  readonly page: LivePage;
  /** What it holds, or undefined while the page has no field for it. */
  readonly typing: string | undefined;
}

/**
 * The phone's own field, which nobody sees. It opens the keyboard for the field in the picture, as
 * in T3 Code's preview, and what is typed goes there. It asks the keyboard for no corrections and
 * no saved passwords.
 */
export function PageField({ page, typing }: PageFieldProps) {
  const { t } = useTranslation();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const open = typing !== undefined;
  useEffect(() => {
    if (open) field.current?.focus();
    else field.current?.blur();
  }, [open]);
  useEffect(() => {
    // Android's Back puts the keyboard away and leaves the field in use, so no tap could open it.
    if (!open || Platform.OS !== "android") return undefined;
    const listener = Keyboard.addListener("keyboardDidHide", page.stopsTyping);
    return () => listener.remove();
  }, [open, page]);
  return (
    <TextInput
      ref={field}
      accessibilityLabel={t("live.typing")}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "yes" : "no-hide-descendants"}
      value={typing ?? ""}
      onChangeText={page.types}
      onSubmitEditing={() => page.presses("Enter")}
      onBlur={page.stopsTyping}
      // An iPhone gives the focus back once a sheet closes, though the page's field is gone by then.
      onFocus={() => {
        if (!open) field.current?.blur();
      }}
      // Of several lines, so that a text someone pastes keeps them. The Return key is the page's.
      multiline
      submitBehavior="submit"
      // Return can send the form, as in any browser. Android would draw it as Done.
      returnKeyType={Platform.OS === "android" ? "go" : "default"}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect={false}
      spellCheck={false}
      textContentType="none"
      importantForAutofill="no"
      caretHidden
      style={{ position: "absolute", top: 0, start: 0, width: 1, height: 1, opacity: 0 }}
    />
  );
}
