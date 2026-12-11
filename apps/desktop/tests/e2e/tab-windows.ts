// The helper windows a page opens and the forms it sends into them, for the agent's acts in
// tab-act.ts, kept in a file of their own so each stays under 400 lines (AGENTS.md, rule 11).
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { app, type WebContents } from "electron";

/**
 * The page in `tab` opens a helper window called `name` with a form, and the person presses a key
 * in it. Gives the helper, and its path once its next navigation stops loading, which stays its
 * own when its form was not sent: the form starts a navigation whether it leaves or not.
 */
export async function pressedHelper(tab: WebContents, name: string) {
  const loaded = new Promise<WebContents>((resolve) => {
    app.once("web-contents-created", (_event, made) => {
      made.once("did-stop-loading", () => resolve(made));
    });
  });
  const opens = `window.helper = open("/choice-posts-here", ${JSON.stringify(name)})`;
  await tab.mainFrame.executeJavaScript(opens, true);
  const helper = await loaded;
  helper.sendInputEvent({ type: "keyDown", keyCode: "a" });
  helper.sendInputEvent({ type: "keyUp", keyCode: "a" });
  const path = new Promise<string>((resolve) => {
    helper.once("did-start-navigation", () => {
      helper.once("did-stop-loading", () => resolve(new URL(helper.getURL()).pathname));
    });
  });
  return { helper, path };
}

/**
 * The person presses in a helper window called `name`, then the page that opened it runs `sends`,
 * which sends a form of its own into the helper. The form is that page's, so the press in the
 * helper sends nothing (§4.4). Gives the helper's path after, and closes it.
 */
async function intoNamed(tab: WebContents, name: string, sends: string): Promise<string> {
  const named = await pressedHelper(tab, name);
  await tab.mainFrame.executeJavaScript(sends);
  const path = await named.path;
  named.helper.close();
  return path;
}

/**
 * A script that sends a form to `action` in the window called `name`, from the page, or from a
 * frame of the page removed at once. Each is a block of its own, as each script on the page shares
 * its top-level names.
 */
function sendsInto(name: string, action: string, from: "page" | "gone frame"): string {
  const form = JSON.stringify({ method: "post", action, target: name });
  const sends = `Object.assign(form, ${form}); place.body.append(form); form.requestSubmit();`;
  if (from === "page")
    return `{ const place = document; const form = place.createElement("form"); ${sends} }`;
  return `{
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const place = frame.contentDocument;
    const form = place.createElement("form");
    ${sends}
    frame.remove();
  }`;
}

/**
 * A form sent into a named helper, to an address with no fragment and with one, and from a frame
 * removed at once (§4.4).
 */
export async function intoNamedWindow(reader: PageReader, tab: WebContents, page: string) {
  await navigateTab(tab, reader, new URL("/choice-posts-popup", page).href, { kind: "job-link" });
  return {
    namedPath: await intoNamed(tab, "target", sendsInto("target", "/applications", "page")),
    namedHashPath: await intoNamed(
      tab,
      "anchored",
      sendsInto("anchored", "/applications#apply", "page"),
    ),
    namedGonePath: await intoNamed(tab, "gone", sendsInto("gone", "/applications", "gone frame")),
  };
}
