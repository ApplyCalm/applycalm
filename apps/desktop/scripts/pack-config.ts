// The settings electron-builder packs the app with.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AfterPackContext, Configuration } from "electron-builder";
import { LINK_SCHEME } from "../src/shared/job-link.ts";
import type { BuildTarget } from "./build-target.ts";
import { tightenTransport } from "./mac-app.ts";
import type { Signing } from "./signing.ts";

const here = dirname(fileURLToPath(import.meta.url));
// assets/brand/applycalm-icon.png in each system's own format, made with electron-builder's icon tool.
const MAC_ICON = join(here, "../packaging/icon.icns");
const WINDOWS_ICON = join(here, "../packaging/icon.ico");
// The same icon at the sizes Linux menus look for, made from it with `sips -z`.
const LINUX_ICONS = join(here, "../packaging/icons");
const ENTITLEMENTS = join(here, "../packaging/entitlements.plist");

/** What the packages say about the app, in the systems' own lists of apps. */
export const ABOUT = {
  // Without an author, Windows shows Electron's maker as the app's.
  author: "ApplyCalm",
  license: "MIT",
  description: "Fills in job applications with the AI agent you have. You press Submit.",
  synopsis: "Job applications with the AI agent you have",
  arabic: "يملأ طلبات التوظيف بمساعد الذكاء الاصطناعي الذي لديك، وأنت من يضغط زر الإرسال.",
  homepage: "https://github.com/ApplyCalm/applycalm",
} as const;

// Chromium's libraries on Debian and Ubuntu, as T3 Code lists them. Ubuntu 24.04 renamed some. The
// gdbus that app-icon.ts and tool-secrets.ts ask with is in libglib2.0-bin.
const DEB_LIBRARIES = [
  "libasound2t64 | libasound2",
  "libatspi2.0-0t64 | libatspi2.0-0",
  "libgbm1",
  "libglib2.0-bin",
  "libgtk-3-0t64 | libgtk-3-0",
  "libnotify4",
  "libnss3",
  "libsecret-1-0",
  "libuuid1",
  "libxss1",
  "libxtst6",
  "xdg-utils",
];

/** What the packing takes from the run of the build. */
export interface PackParts {
  readonly output: string;
  readonly electronVersion: string;
  /** Where the packed Electron comes from. */
  readonly distribution: Pick<Configuration, "electronDist" | "electronDownload">;
  readonly signing: Signing;
  /** The folder of licences, which goes beside the app's code where a person can open it. */
  readonly legal: string;
  /** The folder of the command line tool's script, which starts the packed app beside it. */
  readonly command: string;
}

// Runs before the app is signed, since a change after it would break the signature.
async function afterPack({ appOutDir, electronPlatformName }: AfterPackContext): Promise<void> {
  if (electronPlatformName === "darwin") tightenTransport(join(appOutDir, "ApplyCalm.app"));
}

/**
 * Whether Chromium encrypts the browser's cookies with a key the system keeps. Windows gives the
 * key to the person's own account without asking. macOS gives it to whoever signed the app: an
 * unsigned app is known by its exact bytes, so each update would ask for the keychain password.
 * A build that is no installer is for `system`, and opens the data folder of the installed app.
 */
export function encryptsCookies(
  { installer, forTests }: BuildTarget,
  { signed }: Signing,
  system: NodeJS.Platform = process.platform,
): boolean {
  if (installer === undefined) return system === "win32" && !forTests;
  return installer === "windows" || (installer === "mac" && signed);
}

/**
 * Who brings a newer version of a build. macOS lets an app replace itself only when it is signed, so
 * the person downloads an unsigned one. A build that is no installer has nothing to replace.
 */
export function updatesOf({ installer }: BuildTarget, { signed }: Signing) {
  if (installer === undefined) return "nobody";
  return installer === "mac" && !signed ? "person" : "app";
}

const signedMac = {
  hardenedRuntime: true,
  entitlements: ENTITLEMENTS,
  entitlementsInherit: ENTITLEMENTS,
  notarize: true,
  forceCodeSigning: true,
  // Apple timestamps each signature, which takes seconds. The framework's own covers these files.
  signIgnore: [String.raw`\.pak$`],
};
// Without `identity: null` it would sign with any certificate in the builder's own keychain.
const unsignedMac = { identity: null, hardenedRuntime: false, notarize: false } as const;

function macConfig(forTests: boolean, signed: boolean) {
  return {
    icon: MAC_ICON,
    category: "public.app-category.productivity",
    artifactName: "ApplyCalm-${version}-mac-${arch}.${ext}",
    ...(signed ? signedMac : unsignedMac),
    // A test build has no Dock icon. A person's build keeps it (spikes/electron-package).
    ...(forTests ? { extendInfo: { LSUIElement: true } } : {}),
  };
}

const linux = {
  icon: LINUX_ICONS,
  category: "Office",
  executableName: "applycalm",
  syncDesktopName: true,
  maintainer: ABOUT.homepage,
  synopsis: ABOUT.synopsis,
  artifactName: "ApplyCalm-${version}-linux-${arch}.${ext}",
  desktop: { entry: { Comment: ABOUT.description, "Comment[ar]": ABOUT.arabic } },
};

/**
 * The links the system hands to an installed app ("Open in ApplyCalm"). A build that is not an
 * installer names none, so no development or test copy takes the links of the app a person has.
 */
const protocolsOf = ({ installer }: BuildTarget) =>
  installer === undefined
    ? []
    : [{ name: "Open in ApplyCalm", schemes: [LINK_SCHEME], role: "Viewer" as const }];

export function packConfig(target: BuildTarget, parts: PackParts) {
  const { forTests } = target;
  const { signed, azure } = parts.signing;
  return {
    // The tests watch which app is in front by bundle ID, so a person's own copy must not share it.
    appId: forTests ? "com.applycalm.desktop.test" : "com.applycalm.desktop",
    productName: "ApplyCalm",
    protocols: protocolsOf(target),
    // Test builds unpack resources/app so unchanged Electron binaries can be updated in place.
    asar: !forTests,
    directories: { output: parts.output },
    files: ["**/*"],
    extraResources: [
      { from: parts.legal, to: "legal" },
      { from: parts.command, to: "bin" },
    ],
    electronVersion: parts.electronVersion,
    ...parts.distribution,
    npmRebuild: false,
    nodeGypRebuild: false,
    afterPack,
    // As a shipped build: no ELECTRON_RUN_AS_NODE, no NODE_OPTIONS, no --inspect.
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableCookieEncryption: encryptsCookies(target, parts.signing),
      resetAdHocDarwinSignature: true,
    },
    // Where the app looks for a newer version. The build itself publishes nothing (build.ts).
    publish: { provider: "github", owner: "ApplyCalm", repo: "applycalm" },
    // An update downloads the whole file, so nothing reads the block maps of its parts.
    dmg: { writeUpdateInfo: false },
    mac: macConfig(forTests, signed),
    win: {
      icon: WINDOWS_ICON,
      artifactName: "ApplyCalm-${version}-windows-${arch}.${ext}",
      ...(azure === undefined
        ? { signExecutable: false }
        : { azureSignOptions: azure, forceCodeSigning: true }),
    },
    // Installs for this person alone, so Windows asks for no administrator.
    nsis: { oneClick: true, perMachine: false, differentialPackage: false },
    toolsets: { appimage: "1.0.3" },
    linux,
    deb: { depends: DEB_LIBRARIES },
  } satisfies Configuration;
}
