// The page's calls for a job link from outside the app, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import { type JobLinkBridge, LINK_CHANNELS, parseJobLink } from "../shared/job-link.ts";
import { answeredTrue, hears } from "./send.ts";

export const linkCalls: JobLinkBridge = {
  takeJobLink: async () => parseJobLink(await ipcRenderer.invoke(LINK_CHANNELS.take)) ?? undefined,
  onJobLink: hears(LINK_CHANNELS.came),
  copyJobBookmark: () => answeredTrue(LINK_CHANNELS.copyBookmark),
};
