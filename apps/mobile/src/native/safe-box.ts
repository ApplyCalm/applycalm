// The phone's own safe: Keychain on an iPhone and Keystore on Android. What it holds opens on this
// phone alone. An iPhone opens it only while it is unlocked, and Android also while it is locked.
import {
  deleteItemAsync,
  getItemAsync,
  setItemAsync,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY,
} from "expo-secure-store";
import type { SafeBox } from "@applycalm/core/phone-side/kept";

const OPTIONS = { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const safeBox = (name: "computer" | "settings" | "notices"): SafeBox => ({
  read: () => getItemAsync(name, OPTIONS),
  write: (text) => setItemAsync(name, text, OPTIONS),
  remove: () => deleteItemAsync(name, OPTIONS),
});
