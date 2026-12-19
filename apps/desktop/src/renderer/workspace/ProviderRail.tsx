import { Blocks, Layers, Pi, Plus, Star } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, IconButton } from "@applycalm/ui";
import { onMac } from "../shortcuts.ts";
import { useFrameData } from "../frame/frame-data.ts";
import type { ModelBrowser, Source } from "./picker-models.ts";

interface MarkProps {
  readonly source: Source;
  readonly codex: ReactNode;
}

export function ModelMark({ source, codex }: MarkProps) {
  if (source.kind === "model") return codex;
  return <Icon icon={source.kind === "pi" ? Pi : Blocks} />;
}

function move(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
  if (event.key === (event.currentTarget.matches(":dir(rtl)") ? "ArrowLeft" : "ArrowRight")) {
    event.preventDefault();
    event.currentTarget
      .closest("[data-part=agent-popup]")
      ?.querySelector<HTMLInputElement>("input")
      ?.focus();
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = [...event.currentTarget.querySelectorAll("button")];
  const current = buttons.findIndex((button) => button === document.activeElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  event.preventDefault();
  buttons[(current + step + buttons.length) % buttons.length]?.focus();
}

interface RailProps {
  readonly codex: ReactNode;
  readonly browser: ModelBrowser;
  readonly select: (id: string) => void;
  readonly close: () => void;
}

const initials = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const ACTIVE = "aria-pressed:bg-accent-soft! aria-pressed:text-accent-ink";

function AccountMark({ source, codex }: MarkProps) {
  const badge = source.kind === "model" && source.id !== "codex";
  return (
    <>
      <ModelMark source={source} codex={codex} />
      {badge ? (
        <span
          aria-hidden="true"
          className="absolute end-0 bottom-0 rounded-chip bg-raised px-0.5 text-small font-medium leading-none! text-ink"
        >
          {initials.segment(source.name.trim()).containing(0)?.segment.toUpperCase()}
        </span>
      ) : null}
    </>
  );
}

function ManageProviders({ close }: Pick<RailProps, "close">) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <IconButton
      icon={Plus}
      tabIndex={-1}
      className="mt-auto"
      name={t("composer.manageProviders")}
      onClick={() => {
        close();
        location.hash = `${base}settings`;
      }}
    />
  );
}

export function ProviderRail({ browser, select, close, codex }: RailProps) {
  const { t } = useTranslation();
  const button = (id: string) => ({
    tabIndex: -1,
    "aria-pressed": browser.view === id,
    onClick: () => select(id),
  });
  return (
    <div
      role="toolbar"
      aria-orientation="vertical"
      aria-keyshortcuts={
        onMac()
          ? "Alt+ArrowUp Meta+Shift+ArrowUp Meta+Shift+ArrowDown"
          : "Alt+ArrowUp Control+Shift+ArrowUp Control+Shift+ArrowDown"
      }
      data-part="agent-providers"
      aria-label={t("composer.browseProviders")}
      onKeyDown={move}
      className="flex shrink-0 flex-col items-center gap-1 overflow-y-auto border-e border-line bg-sunken p-1 [&_button:hover]:bg-raised"
    >
      <IconButton
        icon={Star}
        name={t("composer.favorites")}
        {...button("favorites")}
        className={`${ACTIVE} aria-pressed:[&_svg]:fill-current`}
      />
      <IconButton
        icon={Layers}
        name={t("composer.allModels")}
        title={t("frame.withShortcut", {
          name: t("composer.allModels"),
          shortcut: t("composer.railKey"),
        })}
        {...button("all")}
        className={ACTIVE}
      />
      <div className="flex w-full flex-col items-center gap-1 border-t border-line pt-1">
        {browser.sources.map((source) => (
          <button
            type="button"
            key={source.id}
            title={source.name}
            aria-label={source.name}
            {...button(source.id)}
            className={`relative grid size-8 shrink-0 place-items-center rounded-control text-ink-muted hover:text-ink ${ACTIVE} ${FOCUS}`}
          >
            <AccountMark source={source} codex={codex} />
          </button>
        ))}
      </div>
      <ManageProviders close={close} />
    </div>
  );
}
