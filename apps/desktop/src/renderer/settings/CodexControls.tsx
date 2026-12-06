import { Menu } from "@base-ui/react/menu";
import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FolderOpen,
  LogIn,
  RefreshCw,
} from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, TextField } from "@applycalm/ui";
import type { CodexOverview } from "../../shared/settings-info.ts";

export type OverviewView = CodexOverview | "loading" | "failed";
export type BusyState = "none" | "testing" | "signingIn" | "installing";

const ITEM_CLASS =
  "flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken";

function ModelMenuItems({ overview }: { readonly overview: CodexOverview }) {
  const { t } = useTranslation();
  return (
    <>
      <Menu.RadioItem value="" closeOnClick className={ITEM_CLASS}>
        <span className="flex-1">{t("settings.ai.modelDefault")}</span>
        <Menu.RadioItemIndicator>
          <Icon icon={Check} />
        </Menu.RadioItemIndicator>
      </Menu.RadioItem>
      {overview.models.map((item) => (
        <Menu.RadioItem key={item.id} value={item.id} closeOnClick className={ITEM_CLASS}>
          <span className="flex-1 truncate">
            <bdi dir="ltr">{item.displayName}</bdi>
          </span>
          <Menu.RadioItemIndicator>
            <Icon icon={Check} />
          </Menu.RadioItemIndicator>
        </Menu.RadioItem>
      ))}
    </>
  );
}

interface ModelPickerProps {
  readonly overview: CodexOverview;
  readonly selected: string;
  readonly onPick: (model: string) => void;
}

export function ModelPicker({ overview, selected, onPick }: ModelPickerProps) {
  const { t } = useTranslation();
  const labelId = useId();
  const chosen = overview.models.find((item) => item.id === selected);
  const triggerText =
    selected !== ""
      ? (chosen?.displayName ?? selected)
      : overview.activeModel === null
        ? t("settings.ai.modelDefault")
        : t("settings.ai.modelDefaultNamed", { model: overview.activeModel });
  return (
    <div className="flex flex-col items-start gap-2 border-t border-line pt-4">
      <span id={labelId} className="text-small font-medium text-ink">
        {t("settings.ai.modelFieldLabel")}
      </span>
      <p className="text-small text-ink-muted">{t("settings.ai.modelFieldHelp")}</p>
      <Menu.Root>
        <Menu.Trigger
          aria-labelledby={labelId}
          data-part="codex-model-picker"
          className={`inline-flex h-9 max-w-full items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken ${FOCUS}`}
        >
          <span className="truncate">
            {selected !== "" ? <bdi dir="ltr">{triggerText}</bdi> : triggerText}
          </span>
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="start" className="z-30">
            <Menu.Popup className="mt-1 max-h-64 min-w-56 overflow-y-auto rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
              <Menu.RadioGroup
                value={selected}
                onValueChange={(value: unknown) => {
                  if (typeof value === "string") onPick(value);
                }}
              >
                <ModelMenuItems overview={overview} />
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}

interface BinaryPathFieldProps {
  readonly savedPath: string;
  readonly onSave: (next: string) => void;
  readonly onBrowse: () => Promise<void>;
}

export function BinaryPathField({ savedPath, onSave, onBrowse }: BinaryPathFieldProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(savedPath);
  const dirty = draft.trim() !== savedPath;
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <TextField
        key={savedPath}
        label={t("settings.ai.binaryPathLabel")}
        description={t("settings.ai.binaryPathHelp")}
        defaultValue={savedPath}
        name="codex-binary-path"
        onChange={setDraft}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="small"
          disabled={!dirty}
          className="disabled:bg-sunken disabled:text-ink-muted"
          onClick={() => onSave(draft.trim())}
        >
          {t("settings.ai.savePath")}
        </Button>
        <Button size="small" icon={FolderOpen} onClick={() => void onBrowse()}>
          {t("settings.ai.browsePath")}
        </Button>
        {savedPath === "" ? null : (
          <Button size="small" onClick={() => onSave("")}>
            {t("settings.ai.resetPath")}
          </Button>
        )}
      </div>
    </div>
  );
}

interface ActionBarProps {
  readonly view: OverviewView;
  readonly busy: BusyState;
  readonly manualGuide: boolean;
  readonly onTest: () => void;
  readonly onSignIn: () => void;
  readonly onCancelSignIn: () => void;
  readonly onInstall: () => void;
}

export function ActionBar(props: ActionBarProps) {
  const { t } = useTranslation();
  const { view, busy, manualGuide, onTest, onSignIn, onCancelSignIn, onInstall } = props;
  const loaded = view !== "loading" && view !== "failed" ? view : undefined;
  const isMissing = loaded?.state === "missing";
  const isSignedOut = loaded?.state === "signedOut";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="small"
        icon={RefreshCw}
        disabled={view === "loading" || busy !== "none"}
        onClick={onTest}
      >
        {busy === "testing" ? t("settings.ai.testing") : t("settings.ai.testConnection")}
      </Button>
      {isMissing ? (
        <Button
          kind="main"
          size="small"
          icon={Download}
          disabled={busy !== "none"}
          onClick={onInstall}
        >
          {busy === "installing" ? t("settings.ai.installing") : t("settings.ai.install")}
        </Button>
      ) : null}
      {manualGuide ? (
        <Button
          size="small"
          icon={ExternalLink}
          onClick={() => void window.applycalm.openCodexInstallGuide()}
        >
          {t("settings.ai.openGuide")}
        </Button>
      ) : null}
      {busy === "signingIn" ? (
        <Button size="small" onClick={onCancelSignIn}>
          {t("settings.ai.cancelSignIn")}
        </Button>
      ) : loaded !== undefined && !isMissing ? (
        <Button
          kind={isSignedOut ? "main" : "quiet"}
          size="small"
          icon={LogIn}
          pointing
          disabled={busy !== "none"}
          onClick={onSignIn}
        >
          {t("settings.ai.signIn")}
        </Button>
      ) : null}
    </div>
  );
}
