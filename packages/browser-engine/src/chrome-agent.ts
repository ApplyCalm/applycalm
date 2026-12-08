// What the tab says it is: Chrome's user agent and Chromium's client hints, as T3 Code's browser
// does (ARCHITECTURE §4.6; owner, 2026-12-07). Electron is imported as types only, so the parts
// that decide run in Bun's tests.
import type { App, Session } from "electron";

/** Chrome's own user agent on this engine: Electron's without the app's word and Electron's. */
export const chromeUserAgent = (native: string, chromeVersion: string): string =>
  native.replace(
    /\(KHTML, like Gecko\) .* Safari\/537\.36$/,
    `(KHTML, like Gecko) Chrome/${Number.parseInt(chromeVersion, 10)}.0.0.0 Safari/537.36`,
  );

// Chromium writes a made-up brand beside its own, from these by its major version.
const GREASE_CHARS = " (:-./);=?_";
const GREASE_VERSIONS = ["8", "99", "24"] as const;
const SYSTEMS: Readonly<Record<string, string>> = { darwin: "macOS", win32: "Windows" };

/**
 * The client hints Chromium sends with each request: its brands, as Electron builds them with no
 * brand of the app's, and the system.
 */
export function clientHints(chromeVersion: string, platform: string): Record<string, string> {
  const major = Number.parseInt(chromeVersion, 10);
  const made = `Not${GREASE_CHARS.charAt(major % 11)}A${GREASE_CHARS.charAt((major + 1) % 11)}Brand`;
  const grease = `"${made}";v="${GREASE_VERSIONS[major % 3] ?? GREASE_VERSIONS[0]}"`;
  const chromium = `"Chromium";v="${major}"`;
  return {
    "sec-ch-ua": major % 2 === 0 ? `${grease}, ${chromium}` : `${chromium}, ${grease}`,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": `"${SYSTEMS[platform] ?? "Linux"}"`,
  };
}

// A name may end in a dot, which Chromium takes as the same name.
const LOCAL = /^((localhost|.+\.localhost)\.?|\[::1\]|127\.\d+\.\d+\.\d+)$/;

/** Whether Chromium sends client hints to `address`: https, or http on this computer. */
function trusted(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" || (protocol === "http:" && LOCAL.test(hostname));
}

interface Request {
  readonly url: string;
  readonly resourceType: string;
  readonly requestHeaders: Readonly<Record<string, string>>;
}

/**
 * The hints to add to `request`, if any. Electron sends them with the parts of a page only, and a
 * site that compares a page's load with them refuses a load that has none.
 */
export function hintsFor(
  request: Request,
  hints: Record<string, string>,
): Record<string, string> | undefined {
  if (request.resourceType !== "mainFrame" && request.resourceType !== "subFrame") return undefined;
  const has = Object.keys(request.requestHeaders).some(
    (name) => name.toLowerCase() === "sec-ch-ua",
  );
  return has || !trusted(request.url) ? undefined : hints;
}

const CHROME = /\(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/;

/**
 * Makes the sessions made from now on say they are Chrome. A shared worker or a service worker
 * takes only the app-wide user agent, and a site refuses a page whose worker names another
 * browser, so the app-wide one changes. The app's own window keeps Electron's. It fails on a user
 * agent it cannot turn into Chrome's, since the hints would then go out beside Electron's.
 */
export function presentAsChrome(
  app: Pick<App, "userAgentFallback">,
  own: Pick<Session, "setUserAgent">,
  chromeVersion: string,
): void {
  const native = app.userAgentFallback;
  const chrome = chromeUserAgent(native, chromeVersion);
  if (!CHROME.test(chrome))
    throw new Error(`Chrome's user agent cannot be made from "${native}" and "${chromeVersion}".`);
  if (chrome === native) return;
  own.setUserAgent(native);
  app.userAgentFallback = chrome;
}

/** Adds the hints to each page and frame that `profile` loads from a secure address. */
export function sendHints(profile: Session): void {
  const hints = clientHints(process.versions.chrome, process.platform);
  profile.webRequest.onBeforeSendHeaders(
    { urls: ["http://*/*", "https://*/*"] },
    (details, answer) => {
      const added = hintsFor(details, hints);
      answer(
        added === undefined ? {} : { requestHeaders: { ...details.requestHeaders, ...added } },
      );
    },
  );
}
