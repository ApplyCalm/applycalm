// The calls of the page that come back with a yes or no, or with nothing, and how it hears of a
// change (preload.ts).
import { ipcRenderer, type IpcRendererEvent } from "electron";

export async function answeredTrue(channel: string, input?: unknown): Promise<boolean> {
  return (await ipcRenderer.invoke(channel, input)) === true;
}

export async function done(channel: string, input?: unknown): Promise<void> {
  await ipcRenderer.invoke(channel, input);
}

/** Hears `channel`, and gives what ends it, which hands the page no part of ipcRenderer. */
export const listens = (
  channel: string,
  receive: (event: IpcRendererEvent, raw: unknown) => void,
) => {
  ipcRenderer.on(channel, receive);
  return () => {
    ipcRenderer.off(channel, receive);
  };
};

export const hears = (channel: string) => (listener: () => void) =>
  listens(channel, () => listener());
