import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { Blocks, Layers, Pi, Plus, Star } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, IconButton } from "@applycalm/ui";
import { onMac } from "../shortcuts.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { ColourDot, FILLS } from "../account-colour.tsx";
import { isCliSource } from "./cli-picker.ts";
import type { ModelBrowser, Source } from "./picker-models.ts";

/** Each provider's own mark, which only the agent picker may draw (checks/tokens.ts). */
export type Marks = Readonly<Record<"codex" | CliProvider, ReactNode>>;

interface MarkProps {
  readonly source: Source;
  readonly marks: Marks;
}

export function ModelMark({ source, marks }: MarkProps) {
  if (source.kind === "model") return marks.codex;
  if (isCliSource(source)) return marks[source.id];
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
  readonly marks: Marks;
  readonly browser: ModelBrowser;
  readonly select: (id: string) => void;
  readonly close: () => void;
}

const initials = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The tab in view has T3 Code's slim bar of the link colour at the rail's edge, and no fill. */
const ACTIVE =
  "relative aria-pressed:text-ink aria-pressed:after:absolute aria-pressed:after:-end-1 aria-pressed:after:h-5 aria-pressed:after:w-0.75 aria-pressed:after:rounded-full aria-pressed:after:bg-link";

/** A provider's mark, with the initial of a Codex account the person added, in its colour. */
export function AccountMark({ source, marks }: MarkProps) {
  const badge = source.kind === "model" && source.id !== "codex";
  const { colour } = source;
  // The account's initial stands on its colour, in the text colour made for a filled ground. The
  // ring is the button's own ground, which keeps the tile off the mark (ProviderInstanceIcon.tsx).
  const ground = colour === undefined ? "bg-ink-muted" : FILLS[colour];
  return (
    <>
      <ModelMark source={source} marks={marks} />
      {badge ? (
        <span
          aria-hidden="true"
          data-colour={colour}
          className={`rounded-chip px-0.5 text-small font-medium leading-none! text-on-accent ring-2 in-data-[part=lead]:-ms-1 in-data-[part=lead]:self-end in-data-[part=agent-providers]:absolute in-data-[part=agent-providers]:end-0 in-data-[part=agent-providers]:bottom-0 ring-raised in-data-[part=agent-providers]:ring-sunken group-hover/account:ring-lit group-hover/row:ring-lit group-has-data-highlighted/row:ring-lit ${ground}`}
        >
          {initials.segment(source.name.trim()).containing(0)?.segment.toUpperCase()}
        </span>
      ) : (
        <ColourDot colour={colour} className="absolute end-1 bottom-1" />
      )}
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

export function ProviderRail({ browser, select, close, marks }: RailProps) {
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
      className="flex shrink-0 flex-col items-center gap-1 overflow-y-auto border-e border-line bg-sunken p-1 [&_[data-provider-mark]]:size-5"
    >
      <IconButton
        icon={Star}
        name={t("composer.favorites")}
        {...button("favorites")}
        className={`${ACTIVE} [&_svg]:fill-current`}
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
            title={
              isCliSource(source) && browser.cliNotReady.includes(source.id)
                ? t("settings.providers.cli.notReady", { name: source.name })
                : source.name
            }
            aria-label={source.name}
            {...button(source.id)}
            className={`group/account grid size-8 shrink-0 place-items-center rounded-control text-ink hover:bg-lit ${ACTIVE} ${FOCUS}`}
          >
            <AccountMark source={source} marks={marks} />
          </button>
        ))}
      </div>
      <ManageProviders close={close} />
    </div>
  );
}
