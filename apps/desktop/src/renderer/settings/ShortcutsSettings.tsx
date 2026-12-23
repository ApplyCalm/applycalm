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
  NEXT_APPLICATION,
  PALETTE,
  PREVIOUS_APPLICATION,
  SETTINGS,
  SIDEBAR_TOGGLE,
} from "../../shared/chords.ts";
import { chordLabel, heldLabel, onMac } from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

function Keys({ action, keys }: { readonly action: string; readonly keys: string }) {
  return (
    <SettingsRow
      heading="h3"
      title={action}
      control={
        <kbd className="rounded-control border border-line bg-sunken px-2 py-1 font-sans text-small text-ink">
          {keys}
        </kbd>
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
  const send: Record<Choices["sendKey"], string> = {
    enter,
    modEnterForLines: t("settings.shortcuts.byLines", {
      one: enter,
      other: held(enter, true, false),
    }),
    modEnter: held(enter, true, false),
  };
  return { chord: (of: Chord) => chordLabel(of, mac, words), held, enter, send };
}

export function ShortcutsSettings({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { chord, held, enter, send } = useLabels();
  return (
    <>
      <SettingsSection
        title={t("settings.shortcuts.anywhere")}
        description={t("settings.shortcuts.anywhereNote")}
      >
        <Keys action={t("commands.search")} keys={chord(PALETTE)} />
        <Keys action={t("start.newApplication")} keys={chord(NEW_APPLICATION)} />
        <Keys action={t("settings.shortcuts.previous")} keys={chord(PREVIOUS_APPLICATION)} />
        <Keys action={t("settings.shortcuts.next")} keys={chord(NEXT_APPLICATION)} />
        <Keys
          action={t("settings.shortcuts.number")}
          keys={t("settings.shortcuts.range", {
            first: held("1", true, false),
            last: held("9", true, false),
          })}
        />
        <Keys action={t("settings.shortcuts.sidebar")} keys={chord(SIDEBAR_TOGGLE)} />
        <Keys action={t("settings.shortcuts.settings")} keys={chord(SETTINGS)} />
        <Keys action={t("settings.shortcuts.nextPart")} keys={held("F6", false, false)} />
        <Keys action={t("settings.shortcuts.previousPart")} keys={held("F6", false, true)} />
      </SettingsSection>
      <SettingsSection title={t("settings.shortcuts.application")}>
        <Keys action={t("settings.shortcuts.address")} keys={chord(ADDRESS)} />
        <Keys action={t("settings.shortcuts.agent")} keys={chord(AGENT_PICKER)} />
        <Keys action={t("settings.shortcuts.effort")} keys={chord(EFFORT)} />
        <Keys action={t("find.label")} keys={chord(FIND)} />
        <Keys
          action={t("settings.shortcuts.send")}
          keys={send[choicesOf(state.settings).sendKey]}
        />
        <Keys action={t("settings.shortcuts.line")} keys={held(enter, false, true)} />
      </SettingsSection>
    </>
  );
}
