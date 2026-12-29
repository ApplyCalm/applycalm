// Settings' Keyboard shortcuts: every shortcut of the app beside what it does, as T3 Code's
// Keybindings lists them (KeybindingsSettings.tsx). ApplyCalm's are fixed, so no row changes one.
import { useTranslation } from "react-i18next";
import { type Choices, choicesOf } from "../../shared/choices.ts";
import {
  ADDRESS,
  AGENT_PICKER,
  type Chord,
  EFFORT,
  FIND,
  NEW_APPLICATION,
  NEW_APPLICATION_TOO,
  NEW_TAB,
  NEXT_APPLICATION,
  PALETTE,
  PASTE_INLINE,
  PREVIOUS_APPLICATION,
  SETTINGS,
  SIDEBAR_TOGGLE,
  STASH,
  UNDO,
  USAGE,
} from "../../shared/chords.ts";
import { chordLabel, heldLabel, onMac } from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

interface KeysProps {
  readonly action: string;
  readonly keys: string;
  /** Another way to do it, or the last of a row of keys that starts at `keys`. */
  readonly or?: string | undefined;
  readonly to?: string;
  readonly note?: string | undefined;
}

const CAP = "rounded-control border border-line bg-sunken px-2 py-1 font-sans text-small text-ink";

/** What a shortcut does, and its keys, each in a cap of its own with the words beside it. */
function Keys({ action, keys, or, to, note }: KeysProps) {
  const { t } = useTranslation();
  const last = or ?? to;
  return (
    <SettingsRow
      heading="h3"
      title={action}
      description={note}
      control={
        <>
          <kbd className={CAP}>{keys}</kbd>
          {last === undefined ? null : (
            <>
              <span className="text-small text-ink-muted">
                {to === undefined ? t("settings.shortcuts.or") : t("settings.shortcuts.to")}
              </span>
              <kbd className={CAP}>{last}</kbd>
            </>
          )}
        </>
      }
    />
  );
}

/** The labels of the keys, in the person's words and for their keyboard. */
function useLabels() {
  const { t } = useTranslation();
  const mac = onMac();
  const words = { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") };
  const held = (key: string, mod: boolean, shift: boolean) =>
    heldLabel({ key, mod, shift }, mac, words);
  const enter = t("settings.shortcuts.enter");
  const withMod = held(enter, true, false);
  const withShift = held(enter, true, true);
  type BySendKey = Record<Choices["sendKey"], Pick<KeysProps, "keys" | "or" | "note">>;
  const send: BySendKey = {
    enter: { keys: enter },
    modEnterForLines: {
      keys: enter,
      or: withMod,
      note: t("settings.shortcuts.byLines", { one: enter, other: withMod }),
    },
    modEnter: { keys: withMod },
  };
  // The key that goes the other way, or sends and goes on with no agent at work, takes Shift too where the one
  // without it sends.
  const queue: BySendKey = {
    enter: { keys: withMod },
    modEnterForLines: {
      keys: withMod,
      or: withShift,
      note: t("settings.shortcuts.queueByLines", { one: withMod, other: withShift }),
    },
    modEnter: { keys: withShift },
  };
  return { chord: (of: Chord) => chordLabel(of, mac, words), held, enter, send, queue };
}

function Anywhere() {
  const { t } = useTranslation();
  const { chord, held } = useLabels();
  return (
    <SettingsSection
      title={t("settings.shortcuts.anywhere")}
      description={t("settings.shortcuts.anywhereNote")}
    >
      <Keys action={t("commands.search")} keys={chord(PALETTE)} />
      <Keys
        action={t("start.newApplication")}
        keys={chord(NEW_APPLICATION)}
        or={chord(NEW_APPLICATION_TOO)}
      />
      <Keys action={t("settings.shortcuts.previous")} keys={chord(PREVIOUS_APPLICATION)} />
      <Keys action={t("settings.shortcuts.next")} keys={chord(NEXT_APPLICATION)} />
      <Keys
        action={t("settings.shortcuts.number")}
        keys={held("1", true, false)}
        to={held("9", true, false)}
      />
      <Keys action={t("settings.shortcuts.sidebar")} keys={chord(SIDEBAR_TOGGLE)} />
      <Keys
        action={t("settings.shortcuts.undo")}
        keys={chord(UNDO)}
        note={t("settings.shortcuts.undoNote")}
      />
      <Keys
        action={t("settings.shortcuts.rename")}
        keys={held("F2", false, false)}
        note={t("settings.shortcuts.renameNote")}
      />
      <Keys action={t("settings.shortcuts.settings")} keys={chord(SETTINGS)} />
      <Keys action={t("settings.shortcuts.usage")} keys={chord(USAGE)} />
      <Keys
        action={t("settings.shortcuts.nextPart")}
        keys={held("F6", false, false)}
        or={held("F6", true, false)}
      />
      <Keys
        action={t("settings.shortcuts.previousPart")}
        keys={held("F6", false, true)}
        or={held("F6", true, true)}
      />
    </SettingsSection>
  );
}

export function ShortcutsSettings({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { chord, held, enter, send, queue } = useLabels();
  const { sendKey, whileWorking } = choicesOf(state.settings);
  // The keys do the way a plain send does not.
  const other = { now: t("settings.shortcuts.queue"), queue: t("settings.shortcuts.sendNow") };
  return (
    <>
      <Anywhere />
      <SettingsSection title={t("settings.shortcuts.application")}>
        <Keys action={t("settings.shortcuts.address")} keys={chord(ADDRESS)} />
        <Keys action={t("settings.shortcuts.newTab")} keys={chord(NEW_TAB)} />
        <Keys action={t("settings.shortcuts.agent")} keys={chord(AGENT_PICKER)} />
        <Keys action={t("settings.shortcuts.effort")} keys={chord(EFFORT)} />
        <Keys action={t("find.label")} keys={chord(FIND)} />
        <Keys
          action={t("browser.find")}
          keys={chord(FIND)}
          note={t("settings.shortcuts.inBrowser")}
        />
        <Keys action={t("settings.shortcuts.send")} {...send[sendKey]} />
        <Keys action={other[whileWorking]} {...queue[sendKey]} />
        <Keys action={t("settings.shortcuts.sendAndNext")} {...queue[sendKey]} />
        <Keys action={t("settings.shortcuts.line")} keys={held(enter, false, true)} />
        <Keys action={t("settings.shortcuts.paste")} keys={chord(PASTE_INLINE)} />
        <Keys
          action={t("settings.shortcuts.stash")}
          keys={chord(STASH)}
          note={t("settings.shortcuts.stashNote")}
        />
        <Keys
          action={t("settings.shortcuts.recall")}
          keys={held("↑", false, false)}
          note={t("settings.shortcuts.recallNote")}
        />
      </SettingsSection>
    </>
  );
}
