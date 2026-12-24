// The calls of the page that come back with a yes or no, or with nothing (preload.ts).
import { ipcRenderer } from "electron";

export async function answeredTrue(channel: string, input?: unknown): Promise<boolean> {
  return (await ipcRenderer.invoke(channel, input)) === true;
}

export async function done(channel: string, input?: unknown): Promise<void> {
  await ipcRenderer.invoke(channel, input);
}
