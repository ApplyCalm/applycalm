import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { SignInMethod } from "@applycalm/harness-bridge/cli/sign-in";
import { LogOut } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog } from "@applycalm/ui";
import type { CliView } from "./cli-models.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { asksSignIn, type ProviderSignInView, useProviderSignIn } from "./provider-sign-in.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import { HELD, SignInEndLine, SignInWords, ToolSignInButtons } from "./ToolSignIn.tsx";
import { useKeptFocus } from "./use-kept-focus.ts";

interface AccountProps {
  readonly provider: CliProvider;
  /** The setup the person added, whose tool this is. */
  readonly account?: string | undefined;
  readonly view: CliView;
  /** The view is an old answer, so nothing here acts on it yet. */
  readonly waiting?: boolean;
  /** The set-up leaves Sign out to Settings. */
  readonly signOut?: boolean;
}

/** The account the provider's own tool is signed in to, with Sign in or Sign out for it. */
export function CliAccount(props: AccountProps) {
  const { provider, account, view, waiting = false, signOut = true } = props;
  const { t } = useTranslation();
  const signIn = useProviderSignIn(account ?? provider);
  const { words, part } = useKeptFocus();
  const [method, pick] = useState<SignInMethod>();
  const running = signIn.state.kind !== "idle";
  // A tool that finished and still lists no models does not say that it is signed out.
  const unconfirmed = view !== "loading" && view.state === "failed" && asksSignIn(signIn.state);
  const answer = running || unconfirmed ? "signedOut" : view === "loading" ? "loading" : view.state;
  const signedOut = answer === "signedOut";
  if (!signedOut && answer !== "loading" && answer !== "models") return null;
  return (
    <div {...part}>
      <SettingsRow
        title={t("settings.providers.tool.account")}
        part="cli-account"
        stacked={signIn.state.kind === "waiting" && signIn.state.page.opened === false}
        description={
          <div ref={words} tabIndex={-1} className="flex flex-col gap-1 outline-none">
            {signedOut ? <SignInWords provider={provider} view={signIn} /> : null}
            {answer === "loading" ? <p>{t("settings.providers.checking")}</p> : null}
            {answer === "models" ? <SignedInWords provider={provider} signIn={signIn} /> : null}
          </div>
        }
        control={
          signedOut ? (
            <ToolSignInButtons
              view={{ ...signIn, signIn: () => signIn.signIn(method) }}
              waiting={waiting}
            />
          ) : answer === "models" && signOut ? (
            <ToolSignOut provider={provider} signIn={signIn} words={words} waiting={waiting} />
          ) : undefined
        }
      >
        {/* Anthropic asks a product that uses Claude Code to keep each way it signs a person in. */}
        {signedOut && !running && provider === "claude" ? (
          <ClaudeMethod method={method} pick={pick} />
        ) : null}
      </SettingsRow>
    </div>
  );
}

function ClaudeMethod({
  method,
  pick,
}: {
  readonly method: SignInMethod | undefined;
  readonly pick: (method: SignInMethod | undefined) => void;
}) {
  const { t } = useTranslation();
  const label = t("settings.providers.signInMethod");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-small text-ink-muted">{label}</span>
      <ChoicePicker
        part="claude-method"
        label={label}
        disabled={false}
        selected={method ?? "plan"}
        onPick={(value) => pick(value === "console" || value === "sso" ? value : undefined)}
        choices={[
          { value: "plan", label: t("settings.providers.tool.methods.plan") },
          { value: "console", label: t("settings.providers.tool.methods.console") },
          { value: "sso", label: t("settings.providers.tool.methods.sso") },
        ]}
      />
    </div>
  );
}

interface SignedInProps {
  readonly provider: CliProvider;
  readonly signIn: ProviderSignInView;
}

function SignedInWords({ provider, signIn: { state } }: SignedInProps) {
  const { t } = useTranslation();
  const name = providerName(t, provider);
  const end = state.kind === "idle" ? state.end : undefined;
  if (end === "signedIn") return <SignInEndLine end={end} name={name} />;
  return (
    <>
      <p>{t("settings.providers.tool.signedIn", { name })}</p>
      {end === "busy" || end === "signOutFailed" ? <SignInEndLine end={end} name={name} /> : null}
    </>
  );
}

interface SignOutProps extends SignedInProps {
  readonly words: RefObject<HTMLDivElement | null>;
  readonly waiting: boolean;
}

function ToolSignOut({ provider, signIn, words, waiting }: SignOutProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const confirmed = useRef(false);
  const name = providerName(t, provider);
  return (
    <>
      <Button
        size="small"
        icon={LogOut}
        pointing
        aria-disabled={waiting}
        className={HELD}
        onClick={() => {
          if (waiting) return;
          confirmed.current = false;
          setOpen(true);
        }}
      >
        {t("settings.providers.signOut")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => (confirmed.current ? (words.current ?? true) : true)}
        title={t("settings.providers.signOutTitle", { name })}
        confirm={t("settings.providers.signOut")}
        cancel={t("settings.providers.signOutCancel")}
        onConfirm={() => {
          confirmed.current = true;
          setOpen(false);
          signIn.signOut();
        }}
      >
        <p>{t("settings.providers.tool.signOutHelp", { name })}</p>
      </ConfirmDialog>
    </>
  );
}
