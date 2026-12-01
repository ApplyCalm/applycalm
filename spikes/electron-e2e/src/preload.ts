// The page's only way to the main process: one named call.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("spike", {
  echo: (text: string): Promise<unknown> => ipcRenderer.invoke("spike:echo", text),
});
