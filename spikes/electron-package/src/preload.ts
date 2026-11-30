// The page's only way to the main process: two named calls, nothing else.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("spike", {
  echo: (text: string): Promise<unknown> => ipcRenderer.invoke("spike:echo", text),
  done: (shown: string): Promise<unknown> => ipcRenderer.invoke("spike:done", shown),
});
