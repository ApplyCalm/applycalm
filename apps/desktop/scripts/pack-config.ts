// The settings electron-builder packs the app with.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AfterPackContext, Configuration } from "electron-builder";
import type { BuildTarget } from "./build-target.ts";
import { tightenTransport } from "./mac-app.ts";

const ICON = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../assets/brand/applycalm-icon.png",
);

/** What the packing takes from the run of the build. */
export interface PackParts {
  readonly output: string;
  readonly electronVersion: string;
  /** Where the packed Electron comes from. */
  readonly distribution: Pick<Configuration, "electronDist" | "electronDownload">;
}

// Runs before the app is signed, since a change after it would break the signature.
async function afterPack({ appOutDir, electronPlatformName }: AfterPackContext): Promise<void> {
  if (electronPlatformName === "darwin") tightenTransport(join(appOutDir, "ApplyCalm.app"));
}

export function packConfig({ forTests }: BuildTarget, parts: PackParts) {
  return {
    // The tests watch which app is in front by bundle ID, so a person's own copy must not share it.
    appId: forTests ? "com.applycalm.desktop.test" : "com.applycalm.desktop",
    productName: "ApplyCalm",
    // Test builds unpack resources/app so unchanged Electron binaries can be updated in place.
    asar: !forTests,
    directories: { output: parts.output },
    files: ["**/*"],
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
      // macOS ties the cookie key to who signed the app. For an unsigned app that is its exact
      // bytes, so each update would ask for the keychain password, and a No loses every sign-in.
      enableCookieEncryption: false,
      resetAdHocDarwinSignature: true,
    },
    mac: {
      identity: null,
      icon: ICON,
      category: "public.app-category.productivity",
      artifactName: "ApplyCalm-${version}-mac-${arch}.${ext}",
      // A test build has no Dock icon. A person's build keeps it (spikes/electron-package).
      ...(forTests ? { extendInfo: { LSUIElement: true } } : {}),
    },
    win: {
      icon: ICON,
      signExecutable: false,
      artifactName: "ApplyCalm-${version}-alpha-win-x64.zip",
    },
  } satisfies Configuration;
}
