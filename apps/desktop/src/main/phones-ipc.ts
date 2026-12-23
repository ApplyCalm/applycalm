// IPC handlers for Settings' Phones: Phone access, a phone that asks and the phones allowed
// (rule 26; docs/ARCHITECTURE.md §8).
import { app, type BrowserWindow } from "electron";
import { Schema } from "effect";
import { AnswerPhoneSchema, PHONE_CHANNELS, PhoneIdSchema } from "../shared/phones.ts";
import { handle } from "./ipc.ts";
import { PhoneAccess, type PhoneAccessOptions } from "./phone-access.ts";
import { phoneAddresses } from "./phone-addresses.ts";

interface PhonesOptions extends Pick<PhoneAccessOptions, "workspace" | "settings" | "failed"> {
  /** The addresses a test gives in place of this computer's own. */
  readonly addresses: readonly string[] | undefined;
}

/** Listens for phones when the person had Phone access on, and answers how a quit ends it. */
export function servePhones(
  window: BrowserWindow,
  { workspace, settings, failed, addresses }: PhonesOptions,
): () => Promise<void> {
  const access = new PhoneAccess({
    data: app.getPath("userData"),
    workspace,
    settings,
    failed,
    addresses: () => addresses ?? phoneAddresses(),
    changed: () => {
      if (!window.isDestroyed()) window.webContents.send(PHONE_CHANNELS.phonesChanged);
    },
  });
  handle(window, PHONE_CHANNELS.getPhones, Schema.Undefined, () => access.view());
  handle(window, PHONE_CHANNELS.turnPhoneAccess, Schema.Boolean, (on) => access.turn(on));
  handle(window, PHONE_CHANNELS.otherPhonePort, Schema.Undefined, () => access.otherPort());
  handle(window, PHONE_CHANNELS.showPhoneCode, Schema.Undefined, () => access.showCode());
  handle(window, PHONE_CHANNELS.stopPairing, Schema.Undefined, () => access.stopPairing());
  handle(window, PHONE_CHANNELS.answerPhone, AnswerPhoneSchema, ({ ask, allow }) =>
    access.answer(ask, allow),
  );
  handle(window, PHONE_CHANNELS.removePhone, PhoneIdSchema, (phone) =>
    access.remove(Number(phone)),
  );
  void access.start().catch(failed);
  return () => access.quit();
}
