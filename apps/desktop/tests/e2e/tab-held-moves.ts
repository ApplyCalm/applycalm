// A run of tab-held.ts that asks the guard about each move of a form Send it let go, with no
// request made, since the e2e tests have no https site.
import {
  type HeldForm,
  holdForm,
  movedOff,
  passes,
  sendForm,
} from "@applycalm/browser-engine/held";
import type { OnBeforeRequestListenerDetails, WebContents } from "electron";

/**
 * Whether the guard lets a form Send it let go to `from` pass each move of `to` in turn. The form
 * is made up, held in `page` under the request id `request`, so no request leaves.
 */
function passesEach(page: WebContents, request: number, from: string, to: readonly string[]) {
  const kept: HeldForm[] = [];
  const watch = {
    takes: () => true,
    held: (form: HeldForm) => void kept.push(form),
    ended: () => undefined,
  };
  const details: OnBeforeRequestListenerDetails = {
    id: request,
    url: from,
    method: "POST",
    resourceType: "mainFrame",
    referrer: "",
    timestamp: Date.now(),
    uploadData: [],
  };
  holdForm(page, details, () => undefined, watch);
  const [form] = kept;
  if (form === undefined || !sendForm(form.id)) throw new Error("The made-up form was never held");
  const passed = to.map((url) => passes(request, url));
  movedOff(request);
  return passed;
}

/** Whether a form its site moves to https and back to http passes, and one kept on http. */
export const movedBackToHttp = (tab: { readonly page: WebContents }) => ({
  backToHttp: passesEach(tab.page, -1, "http://maple.example/apply", [
    "https://maple.example/step",
    "http://maple.example/back",
  ]),
  withinHttp: passesEach(tab.page, -2, "http://maple.example/apply", [
    "http://maple.example/step",
    "http://maple.example/back",
  ]),
});
