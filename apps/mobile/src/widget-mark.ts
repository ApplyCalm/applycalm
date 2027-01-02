// ApplyCalm's mark in the part of the iPhone app that draws the lock screen and the place beside the
// camera. `expo-widgets` takes no picture for it, so this adds one, as T3 Code does with its logo.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExpoConfig } from "expo/config";
import { withDangerousMod, withXcodeProject, type XcodeProject } from "expo/config-plugins";

const TARGET = "ExpoWidgetsTarget";
const CATALOG = "Assets.xcassets";
/** What `AtWork.tsx` names the picture. */
const MARK = "Mark";
const PHASE = "Compile the pictures of the lock screen";

const INFO = { author: "expo", version: 1 };
const DARK = [{ appearance: "luminosity", value: "dark" }];

/** The picture as Xcode reads it, with the mark for a light and for a dark background. */
const PICTURE = {
  info: INFO,
  images: [
    { idiom: "universal", filename: "applycalm-mark-light.svg" },
    { idiom: "universal", filename: "applycalm-mark-dark.svg", appearances: DARK },
  ],
  properties: { "preserves-vector-representation": true },
};

// Xcode leaves out the usual phase for pictures in a target of expo-widgets, so a step of its own
// puts them into the app.
const COMPILES = [
  "set -e",
  'DEST="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}"',
  'mkdir -p "$DEST"',
  `xcrun actool "\${SRCROOT}/${TARGET}/${CATALOG}" --compile "$DEST" --platform "\${PLATFORM_NAME}" --minimum-deployment-target "\${IPHONEOS_DEPLOYMENT_TARGET}" --output-format human-readable-text`,
].join("\n");

/** Writes the picture beside the rest of that part. */
export function writeMark(brand: string, ios: string): void {
  const catalog = join(ios, TARGET, CATALOG);
  const picture = join(catalog, `${MARK}.imageset`);
  mkdirSync(picture, { recursive: true });
  writeFileSync(join(catalog, "Contents.json"), JSON.stringify({ info: INFO }));
  writeFileSync(join(picture, "Contents.json"), JSON.stringify(PICTURE));
  for (const { filename } of PICTURE.images)
    copyFileSync(join(brand, filename), join(picture, filename));
}

/** Adds the step to the part in `project`, which a prebuild with `--no-clean` has already. */
export function addStep(project: XcodeProject): void {
  if (project.pbxItemByComment(PHASE, "PBXShellScriptBuildPhase") !== null) return;
  const target = project.findTargetKey(TARGET);
  if (target === null) throw new Error(`The project has no target ${TARGET}.`);
  project.addBuildPhase(
    [],
    "PBXShellScriptBuildPhase",
    PHASE,
    target,
    { shellPath: "/bin/sh", shellScript: COMPILES, alwaysOutOfDate: true },
    undefined,
  );
}

/** Whether the app gets that part. A build signed with a free Apple account can go without it. */
const hasPart = ({ plugins = [] }: ExpoConfig): boolean =>
  plugins.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === "expo-widgets");

/**
 * Adds the mark to the iPhone's part. The changes to a project run in the reverse order, so this
 * comes before the plugin that makes the part, which the app's config names.
 */
export function withMark(config: ExpoConfig): ExpoConfig {
  if (!hasPart(config)) return config;
  const written = withDangerousMod(config, [
    "ios",
    (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest;
      writeMark(join(projectRoot, "../../assets/brand"), platformProjectRoot);
      return mod;
    },
  ]);
  return withXcodeProject(written, (mod) => {
    addStep(mod.modResults);
    return mod;
  });
}
