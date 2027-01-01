import { type ComponentRef, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, Platform, TextInput } from "react-native";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";

interface PageFieldProps {
  readonly page: LivePage;
  /** What it holds, or undefined while the page has no field for it. */
  readonly typing: string | undefined;
  /** Whether that is a password. */
  readonly secret: boolean;
}

/**
 * The phone's own field, which nobody sees. It opens the keyboard for the field in the picture, as
 * in T3 Code's preview, and what is typed goes there. A password has one of its own, as an iPhone
 * then puts other makers' keyboards away and Android's learns nothing.
 */
export function PageField({ page, typing, secret }: PageFieldProps) {
  const open = typing !== undefined;
  useEffect(() => {
    // Android's Back puts the keyboard away and leaves the field in use, so no tap could open it.
    if (!open || Platform.OS !== "android") return undefined;
    const listener = Keyboard.addListener("keyboardDidHide", page.stopsTyping);
    return () => listener.remove();
  }, [open, page]);
  return (
    <>
      <OwnField page={page} typing={secret ? undefined : typing} />
      <OwnField page={page} typing={secret ? typing : undefined} secret />
    </>
  );
}

interface OwnFieldProps {
  readonly page: LivePage;
  readonly typing: string | undefined;
  readonly secret?: boolean;
}

/** One of the two, in use while it has `typing`. It asks the keyboard for no corrections and no
 * saved passwords. */
function OwnField({ page, typing, secret = false }: OwnFieldProps) {
  const { t } = useTranslation();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const first = useRef(true);
  const key = useRef<string>(undefined);
  const empties = secret && Platform.OS === "ios";
  const open = typing !== undefined;
  useEffect(() => {
    if (open) field.current?.focus();
    else field.current?.blur();
  }, [open]);
  return (
    <TextInput
      ref={field}
      accessibilityLabel={t("live.typing")}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "yes" : "no-hide-descendants"}
      value={typing ?? ""}
      onChangeText={(value) => {
        page.types(value, empties && first.current ? { key: key.current } : undefined);
        if (value !== "") first.current = false;
        key.current = undefined;
      }}
      onKeyPress={({ nativeEvent }) => {
        key.current = nativeEvent.key;
      }}
      onSubmitEditing={() => page.presses("Enter")}
      // The other one takes over at times, and the keyboard stays.
      onBlur={() => {
        if (open) page.stopsTyping();
      }}
      // An iPhone gives the focus back once a sheet closes, though the page's field is gone by then.
      onFocus={() => {
        first.current = true;
        if (!open) field.current?.blur();
      }}
      // Of several lines, so that a text someone pastes keeps them. A password has one line. The
      // Return key is the page's.
      multiline={!secret}
      secureTextEntry={secret}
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
