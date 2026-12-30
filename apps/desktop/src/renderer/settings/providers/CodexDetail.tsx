import type { TFunction } from "i18next";
import { Copy, ExternalLink } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";
import type { ProviderOverview } from "../../../shared/providers.ts";
import { type AccountColour, type AccountLook, colourOf } from "../../../shared/account-look.ts";
import type { AccountStays, CodexAccount } from "../../../shared/settings.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import { HomeRow, NameRow, RemoveRow } from "./AccountRows.tsx";
import { ColourRow, DetailsRow } from "./AccountLookRows.tsx";
import { AccountsRow } from "./AddAccountRow.tsx";
import {
  KeyForm,
  type KeySignInState,
  offersSignIn,
  SignInButtons,
  useKeySignIn,
} from "./KeySignIn.tsx";
import {
  DetailHeader,
  InstallButtons,
  LocationRow,
  NoticeLine,
  type ProviderNotice,
} from "./DetailParts.tsx";
import { andCustomCodex } from "../../custom-models.ts";
import { CustomModelsRow } from "./CustomModelsRow.tsx";
import { codexStatus, codexVersion, type CodexView } from "./provider-status.ts";
import { providerName } from "./provider-words.ts";
import { type PickerAccess, PickerRow } from "./PickerRow.tsx";
import { LimitRow } from "./LimitRow.tsx";
import { MenuModels } from "./MenuModels.tsx";
import { ResetCodex } from "./ResetCodex.tsx";
import { RunsRow } from "./RunsRow.tsx";
import { useFocusAfterReset } from "./reset-focus.ts";
import { SignOut, offersSignOut } from "./SignOut.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { FolderRow, PathField, ToolSetupRows } from "./ToolSetupRows.tsx";
import { UpdateRow } from "./UpdateRow.tsx";
import { type ToolSetups, useUnreadable } from "./use-tool-setup.ts";
import type { ToolNews } from "./tool-updates.ts";

export type CodexBusy = "none" | "signingIn" | "otherSignIn" | "installing";

/** The key of the setup the page is of: "codex" for the person's own Codex, or an account's id. */
const keyOfPage = ({ place }: CodexDetailProps) => place.account?.id ?? "codex";

/** The path saved for the page's Codex, which for an account with none is the person's own Codex's. */
const savedPath = (props: CodexDetailProps): string | undefined =>
  props.setups.of(keyOfPage(props)).path ?? props.setups.of("codex").path;

export function useCodexWords(props: CodexDetailProps): string {
  const { provider, codex, setups, place } = props;
  const { t } = useTranslation();
  const unreadable = useUnreadable(setups, keyOfPage(props));
  if (codex === "loading") return t("settings.providers.checking");
  if (codex === "failed") return t("settings.providers.checkFailed");
  if (codex.state === "signedOut")
    return codex.signInFileLocked === true
      ? t("settings.providers.state.codexSignInLocked")
      : t("settings.providers.state.codexSignedOut");
  if (codex.state === "homeChanged") {
    if (codex.accountFolderChanged === true)
      return t("settings.providers.state.codexAccountFolderChanged");
    return place.account
      ? t("settings.providers.state.codexHomeChanged")
      : t("settings.providers.state.codexDefaultChanged");
  }
  if (codex.state === "error") {
    if (unreadable)
      return place.account
        ? t("settings.providers.state.accountValueUnreadable")
        : t("settings.providers.state.valueUnreadable", { name: providerName(t, "codex") });
    if (codex.folderUnusable === true) return t("settings.providers.state.codexDefaultUnusable");
    if (codex.accountKind === "apiKey") return t("settings.providers.state.codexKeyModelsFailed");
    if (codex.accountKind === "chatgpt") return t("settings.providers.state.codexChatModelsFailed");
    // As T3 Code's "Reinstall needed", for a Codex whose npm package lost its platform package.
    return codex.missingFiles
      ? t("settings.providers.state.codexMissingFiles")
      : t("settings.providers.state.codexError");
  }
  if (codex.state === "missing") {
    if (savedPath(props) !== undefined)
      return t("settings.providers.state.pathMissing", { name: providerName(t, "codex") });
    return provider.desktopApp
      ? t("settings.providers.state.missingDesktop")
      : t("settings.providers.state.missing");
  }
  if (codex.accountKind === "chatgpt") return t("settings.providers.state.codexReadyChatGpt");
  if (codex.accountKind === "apiKey") return t("settings.providers.state.codexReadyApiKey");
  return t("settings.providers.state.codexReady");
}

export interface CodexActions {
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
  /** Signs Codex in with the OpenAI API key the person typed. */
  readonly onSignInKey: (apiKey: string) => void;
  readonly onCancelSignIn: () => void;
  /** Opens the running sign-in's page in the person's browser again. */
  readonly onOpenSignIn: () => void;
  /** Copies the running sign-in's link, for a browser the person opens it in. */
  readonly onCopySignInLink: () => void;
  readonly onInstall: () => void;
  readonly onCancelInstall: () => void;
  readonly onGuide: () => void;
  /** Takes all that is saved for the person's own Codex away. */
  readonly onReset: () => void;
  /** Opens Add account's dialog. */
  readonly onStartAdd: () => void;
  readonly onRename: (name: string) => void;
  /** Gives the page's Codex a colour the pickers show, or takes it away. */
  readonly onColour: (colour: AccountColour | null) => void;
  /** Lets ApplyCalm ask Codex for the account's email and plan, or stops it. */
  readonly onShowDetails: (show: boolean) => void;
  /** `held` says the default Codex folder goes with the account's, as the person read. */
  readonly onRemove: (stays: (why: AccountStays) => void, held: boolean) => void;
}

/** Which Codex this page shows, beside the accounts the person added. */
export interface AccountPlace {
  /** This page's account, or undefined for the Codex in the person's own home. */
  readonly account: CodexAccount | undefined;
  /** The colour the person chose for it, and whether its email and plan show. */
  readonly look: AccountLook | undefined;
  /** Whether a colour has an account to tell this one from. */
  readonly coloured: boolean;
  readonly sharing: readonly Pick<CodexAccount, "id" | "name">[];
  /** Whether the default Codex folder is in this account's folder, or undefined until known. */
  readonly holdsDefault: boolean | undefined;
  /** Whether new applications start with this page's Codex. */
  readonly inUse: boolean;
  /** Whether they start with a model of this page, as an account with no fields has Codex's own. */
  readonly modelsInUse: boolean;
}

export interface CodexDetailProps extends PickerAccess {
  readonly provider: ProviderOverview;
  readonly codex: CodexView;
  /** Whether `codex` is the last check's answer, with a new one on its way. */
  readonly checking?: boolean | undefined;
  /** Whether that new one takes over a second. */
  readonly slow?: boolean | undefined;
  readonly news?: ToolNews | undefined;
  /** What the person set for the tool itself, such as its path. */
  readonly setups: ToolSetups;
  readonly savedModel: string;
  readonly savedEffort: string;
  readonly savedSpeed: string;
  readonly busy: CodexBusy;
  /** Whether Codex gave this page's sign-in its page, which the person can open again or copy. */
  readonly signInPage: boolean;
  readonly notice: ProviderNotice | undefined;
  readonly place: AccountPlace;
  readonly actions: CodexActions;
  /** An account page's heading, which takes the focus when Add account's dialog closes over it. */
  readonly headingRef?: RefObject<HTMLHeadingElement | null>;
}

function statusControl(
  t: TFunction,
  props: CodexDetailProps,
  keySignIn: KeySignInState,
): ReactNode {
  const { provider, codex, busy, actions } = props;
  if (busy === "signingIn") {
    // As T3 Code's: for a page that did not open, or that the person closed.
    return (
      <>
        {props.signInPage ? (
          <>
            <Button size="small" icon={ExternalLink} onClick={actions.onOpenSignIn}>
              {t("settings.providers.openSignIn")}
            </Button>
            <IconButton
              icon={Copy}
              name={t("settings.providers.copySignInLink")}
              onClick={actions.onCopySignInLink}
            />
          </>
        ) : null}
        <Button size="small" onClick={actions.onCancelSignIn}>
          {t("settings.providers.cancelSignIn")}
        </Button>
      </>
    );
  }
  // A running install keeps its Cancel through a check, whatever the check finds.
  const installing = busy === "installing";
  if (installing || codexStatus(codex) === "missing") {
    // An install would not change the saved path, which ApplyCalm keeps using. Its field is below.
    // An installer takes the tool away for a while as it updates it.
    if (!installing && (savedPath(props) !== undefined || props.news?.replaces)) return undefined;
    return (
      <InstallButtons
        installable={installing || provider.installable}
        checking={props.checking === true}
        installing={installing}
        onInstall={actions.onInstall}
        onCancel={actions.onCancelInstall}
        onGuide={actions.onGuide}
      />
    );
  }
  if (codex === "loading" || codex === "failed") return undefined;
  // T3 Code's Reinstall runs the vendor's update command, which ApplyCalm does not keep. The guide
  // says how to install it again.
  if (codex.state === "error" && codex.missingFiles) {
    return (
      <Button size="small" icon={ExternalLink} onClick={actions.onGuide}>
        {t("settings.providers.openGuide")}
      </Button>
    );
  }
  // As T3 Code's: the same sign-in, and Codex keeps the account until a new one has signed in.
  // A Codex that needs no OpenAI sign-in is ready with no account, and T3 Code offers no change.
  if (!offersSignIn({ codex })) return undefined;
  // Starting a second sign-in would cancel the first one.
  const signedIn = codex.signedIn;
  return (
    <SignInButtons
      state={keySignIn}
      signedIn={signedIn}
      disabled={busy !== "none" || props.checking === true}
      onSignIn={actions.onSignIn}
    />
  );
}

// A later check of the same folder can settle an unknown billing method or change it.
function currentNotice({ notice, codex }: CodexDetailProps): ProviderNotice | undefined {
  if (notice === "signedInDone" && (typeof codex === "string" || !codex.signedIn)) return undefined;
  if (
    typeof codex !== "string" &&
    (codex.state === "signedOut" || codex.state === "homeChanged") &&
    (notice === "signOutFailed" ||
      notice === "signOutBusy" ||
      (notice === "keyUnconfirmed" && codex.state === "signedOut"))
  )
    return undefined;
  if (notice !== "keyUnconfirmed") return notice;
  if (codex === "loading" || codex === "failed") return "signInFailed";
  if (codex.accountKind === "apiKey") return notice;
  if (codex.state === "homeChanged") return "keyMayBill";
  return codex.accountKind === "chatgpt" ? undefined : "signInFailed";
}

/** Whether Codex is ready, and the sign-in or the install that would make it so. */
export function StatusRow({ props }: { readonly props: CodexDetailProps }) {
  const { t } = useTranslation();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const words = useCodexWords(props);
  const keySignIn = useKeySignIn(props.busy !== "signingIn" && offersSignIn(props));
  const control = statusControl(t, props, keySignIn);
  const canSignOut = !keySignIn.keyOpen && offersSignOut(props);
  const message = currentNotice(props);
  const notice =
    message === undefined ? null : (
      <NoticeLine notice={message} name={t("settings.providers.names.codex")} />
    );
  const billingWarning = message === "keyUnconfirmed" || message === "keyMayBill";
  const billingUnknown =
    props.notice === "keyUnconfirmed" &&
    message === "signInFailed" &&
    (props.codex === "loading" || props.codex === "failed" || props.codex.state === "error");
  const description =
    message === "signInChecking" || message === "signInCancelling" ? (
      notice
    ) : (
      <div className="flex flex-col gap-1">
        <p ref={statusRef} tabIndex={-1}>
          {words}
        </p>
        {billingWarning ? null : notice}
      </div>
    );
  return (
    <SettingsRow
      title={t("settings.providers.statusRow")}
      description={description}
      control={canSignOut ? <SignOut props={props} statusRef={statusRef} /> : control}
      part="status"
    >
      {canSignOut ? (
        <div className="flex flex-wrap items-center gap-2 @min-[32rem]/row:justify-end">
          {control}
        </div>
      ) : null}
      {billingWarning ? notice : null}
      {billingUnknown ? (
        <p role="alert" className="text-danger">
          {t("settings.providers.keyMayBill")}
        </p>
      ) : null}
      {keySignIn.keyOpen ? (
        <KeyForm
          disabled={props.busy !== "none"}
          onConnect={(apiKey) => {
            keySignIn.setKeyOpen(false);
            props.actions.onSignInKey(apiKey);
          }}
        />
      ) : null}
    </SettingsRow>
  );
}

/** The rows only the person's own Codex has, or only an account has. */
function PlaceRows({ props }: { readonly props: CodexDetailProps }) {
  const { account, inUse } = props.place;
  const { actions } = props;
  const busy = props.busy !== "none";
  const own = { id: "codex", account: account?.id, setups: props.setups, disabled: busy } as const;
  const status = codexStatus(props.codex);
  const runs = (
    <RunsRow
      provider="codex"
      account={account?.id}
      inUse={inUse}
      ready={status === "checking" ? undefined : status === "ready"}
      missing="status"
      pickerState={props.pickerState}
    />
  );
  if (account !== undefined) {
    // What the check found for the person's own Codex is not where this account's own path leads.
    const { path } = props.setups.of(account.id);
    const provider = path ? { ...props.provider, foundIn: "configured" as const } : props.provider;
    return (
      <>
        <LocationRow provider={provider}>
          <PathField key={account.id} {...own} />
        </LocationRow>
        <HomeRow account={account} />
        {runs}
        <ToolSetupRows key={`${account.id} tool`} {...own} />
        <RemoveRow
          key={account.id}
          account={account}
          holdsDefault={props.place.holdsDefault}
          onRemove={actions.onRemove}
          disabled={busy}
        />
      </>
    );
  }
  return (
    <>
      <LocationRow provider={props.provider}>
        <PathField {...own} />
      </LocationRow>
      <FolderRow {...own} />
      {runs}
      <AccountsRow onStartAdd={actions.onStartAdd} disabled={busy} />
      <PickerRow pickerState={props.pickerState} provider="codex" available />
      <ToolSetupRows {...own} />
    </>
  );
}

/** The models Codex lists with the person's own beside them, and the row that adds one. */
function CodexModels({
  loaded,
  props,
}: {
  readonly loaded: CodexOverview | undefined;
  readonly props: CodexDetailProps;
}) {
  const { setups, place, savedModel } = props;
  const key = keyOfPage(props);
  const custom = setups.of(key).models ?? [];
  return (
    <>
      {loaded === undefined ? null : (
        <MenuModels
          source="codex"
          models={andCustomCodex(loaded, custom).models.map((one) => ({
            id: one.id,
            name: one.displayName,
          }))}
          own={loaded.ownModel}
        />
      )}
      <CustomModelsRow
        key={`${key} models`}
        id="codex"
        account={place.account?.id}
        setups={setups}
        disabled={props.busy !== "none"}
        chosen={place.modelsInUse ? savedModel || undefined : undefined}
      />
    </>
  );
}

/**
 * Codex, the provider ApplyCalm runs applications with, in the person's own home or an account's:
 * sign-in, the models in the agent menu, and where Codex keeps the sign-in.
 */
export function CodexDetail(props: CodexDetailProps) {
  const { provider, codex } = props;
  const { account, look, coloured } = props.place;
  const busy = props.busy !== "none";
  const loaded = codex === "loading" || codex === "failed" ? undefined : codex;
  const version = codexVersion(codex, provider.version, account?.id);
  // The saved settings are the person's own Codex's, which every account runs with.
  const chosen = [props.savedModel, props.savedEffort, props.savedSpeed];
  const changed =
    chosen.some((value) => value !== "") || Object.keys(props.setups.of("codex")).length > 0;
  const reset =
    account === undefined && changed ? (
      <ResetCodex onReset={props.actions.onReset} disabled={busy} />
    ) : undefined;
  const heading = useFocusAfterReset(reset === undefined);
  return (
    <>
      <DetailHeader
        id="codex"
        account={account?.name}
        colour={colourOf(look)}
        version={version}
        status={codexStatus(codex)}
        slow={props.slow}
        action={reset}
        headingRef={account === undefined ? heading : props.headingRef}
      />
      <div className="flex flex-col divide-y divide-line">
        {/* Each page has its own sign-in method and key field, which go when it does. */}
        <StatusRow key={account?.id ?? "codex"} props={props} />
        <UpdateRow key={`${account?.id ?? "codex"} update`} id="codex" news={props.news} />
        <DetailsRow
          codex={codex}
          look={look}
          onShowDetails={props.actions.onShowDetails}
          disabled={busy}
        />
        {account === undefined ? null : (
          <NameRow
            key={`${account.id} ${account.name}`}
            account={account}
            onRename={props.actions.onRename}
            disabled={busy}
          />
        )}
        {coloured ? (
          <ColourRow look={look} onColour={props.actions.onColour} disabled={busy} />
        ) : null}
        <CodexModels loaded={loaded} props={props} />
        {loaded?.signedIn ? <LimitRow provider="codex" account={account?.id} /> : null}
        <PlaceRows props={props} />
      </div>
    </>
  );
}
