import { LogIn } from "lucide-react";
import { type ClipboardEvent, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, TextField } from "@applycalm/ui";
import { API_KEY_MOST } from "../../../shared/settings-info.ts";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import type { CodexView } from "./provider-status.ts";

/** How Codex signs in, as T3 Code's Codex offers: a ChatGPT account, or an OpenAI API key. */
export type SignInMethod = "chatgpt" | "apiKey";

/** The method the person picked, and whether the key's field is open. Both go with the row. */
export interface KeySignInState {
  readonly method: SignInMethod;
  readonly setMethod: (method: SignInMethod) => void;
  readonly keyOpen: boolean;
  readonly setKeyOpen: (open: boolean) => void;
}

export function useKeySignIn(available: boolean): KeySignInState {
  const [method, setMethod] = useState<SignInMethod>("chatgpt");
  const [keyOpen, setKeyOpen] = useState(false);
  // Check again can find a different account. Leave the field closed when the check ends.
  if (keyOpen && !available) setKeyOpen(false);
  return { method, setMethod, keyOpen, setKeyOpen };
}

/** Whether the row offers a sign-in: Codex is signed out, or has an account to change. */
export function offersSignIn({
  codex,
  checking,
}: {
  readonly codex: CodexView;
  readonly checking?: boolean | undefined;
}): boolean {
  if (checking || codex === "loading" || codex === "failed") return false;
  // Codex would fail to save a new sign-in over a file this person can't open.
  if (codex.signInFileLocked === true) return false;
  // Nor can it save one in a folder that takes no new file.
  if (codex.folderUnusable === true) return false;
  return codex.state === "signedOut" || (codex.signedIn && codex.accountKind !== null);
}

// A held button looks held, as the page's others do.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface SignInButtonsProps {
  readonly state: KeySignInState;
  /** Whether Codex has an account to change, or none yet. */
  readonly signedIn: boolean;
  readonly disabled: boolean;
  readonly onSignIn: () => void;
}

// The picker comes last so its edge lines up with the Model picker in both languages.
export function SignInButtons({ state, signedIn, disabled, onSignIn }: SignInButtonsProps) {
  const { t } = useTranslation();
  if (state.keyOpen) {
    return (
      <Button size="small" onClick={() => state.setKeyOpen(false)}>
        {t("settings.providers.cancelSignIn")}
      </Button>
    );
  }
  const start = state.method === "apiKey" ? () => state.setKeyOpen(true) : onSignIn;
  return (
    <>
      {signedIn ? (
        <Button className={OFF} disabled={disabled} onClick={start}>
          {t("settings.providers.changeAccount")}
        </Button>
      ) : (
        <Button kind="main" icon={LogIn} pointing disabled={disabled} onClick={start}>
          {t("settings.providers.signIn")}
        </Button>
      )}
      <ChoicePicker
        part="codex-sign-in-method"
        label={t("settings.providers.signInMethod")}
        choices={[
          { value: "chatgpt", label: t("settings.providers.methodChatGpt") },
          { value: "apiKey", label: t("settings.providers.methodApiKey") },
        ]}
        selected={state.method}
        onPick={(value) => state.setMethod(value === "apiKey" ? "apiKey" : "chatgpt")}
        disabled={disabled}
      />
    </>
  );
}

// The browser applies maxLength before main can trim a pasted key.
function pasteKey(event: ClipboardEvent<HTMLFormElement>, change: (key: string | null) => void) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement) || field.disabled) return;
  const { value, selectionStart, selectionEnd } = field;
  if (selectionStart === null || selectionEnd === null) return;
  const pasted =
    value.slice(0, selectionStart) +
    event.clipboardData.getData("text/plain") +
    value.slice(selectionEnd);
  if (pasted.length <= API_KEY_MOST) return;
  event.preventDefault();
  const trimmed = pasted.trim();
  const accepted = trimmed.length <= API_KEY_MOST ? trimmed : null;
  field.value = accepted ?? "";
  // A password field strips line breaks. Connect must send the value the field kept.
  change(accepted === null ? null : field.value);
}

/**
 * The OpenAI API key's field and its Connect, as T3 Code's key form. The key lives in this form
 * alone, so it is gone once the form closes, which Connect does.
 */
export function KeyForm({
  disabled,
  onConnect,
}: {
  readonly disabled: boolean;
  readonly onConnect: (apiKey: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [apiKey, setApiKey] = useState<string | null>("");
  const blank = apiKey === null || apiKey.trim() === "";
  const form = useRef<HTMLFormElement>(null);
  // The button that opened the form is gone. Add account's dialog would take the keyboard itself.
  useLayoutEffect(() => form.current?.querySelector("input")?.focus(), []);
  return (
    <form
      ref={form}
      className="flex flex-col gap-3"
      onPaste={(event) => pasteKey(event, setApiKey)}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !blank) onConnect(apiKey);
      }}
    >
      <TextField
        label={t("settings.providers.apiKeyLabel")}
        description={t("settings.providers.apiKeyHelp")}
        error={
          apiKey === null
            ? t("settings.providers.keyTooLong", { limit: count(API_KEY_MOST, locale) })
            : undefined
        }
        defaultValue=""
        secret={apiKey === null || apiKey === "" ? "empty" : "filled"}
        maxLength={API_KEY_MOST}
        onChange={setApiKey}
        disabled={disabled}
      />
      <Button
        type="submit"
        size="small"
        className={`self-start ${OFF}`}
        disabled={disabled || blank}
      >
        {t("settings.providers.connect")}
      </Button>
    </form>
  );
}
