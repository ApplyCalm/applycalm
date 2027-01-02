import { deepEqual, equal, ok, throws } from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { ExpoConfig } from "expo/config";
import { IOSConfig } from "expo/config-plugins";
import { addStep, withMark, writeMark } from "../src/widget-mark.ts";

const BRAND = join(import.meta.dirname, "../../../assets/brand");
const ios = mkdtempSync(join(tmpdir(), "applycalm-mark-"));
after(() => rmSync(ios, { recursive: true, force: true }));

const Picture = Schema.fromJsonString(
  Schema.Struct({
    images: Schema.Array(
      Schema.Struct({ filename: Schema.String, appearances: Schema.optionalKey(Schema.Unknown) }),
    ),
  }),
);

void test("the lock screen's part gets the mark for a light and for a dark background", () => {
  writeMark(BRAND, ios);
  // A prebuild with `--no-clean` starts from the last one's files.
  writeMark(BRAND, ios);
  const folder = join(ios, "ExpoWidgetsTarget/Assets.xcassets/Mark.imageset");
  const { images } = Schema.decodeUnknownSync(Picture)(
    readFileSync(join(folder, "Contents.json"), "utf8"),
  );
  deepEqual(
    images.map(({ filename, appearances }) => [filename, appearances !== undefined]),
    [
      ["applycalm-mark-light.svg", false],
      ["applycalm-mark-dark.svg", true],
    ],
  );
  equal(readdirSync(folder).length, 3);
  for (const { filename } of images)
    ok(readFileSync(join(folder, filename)).equals(readFileSync(join(BRAND, filename))));
});

/** A project of Xcode with one target, as far as the step needs one. */
function projectWith(target: string) {
  const root = mkdtempSync(join(ios, "project-"));
  mkdirSync(join(root, "ios/Made.xcodeproj"), { recursive: true });
  const id = "AAAAAAAAAAAAAAAAAAAAAAAA";
  writeFileSync(
    join(root, "ios/Made.xcodeproj/project.pbxproj"),
    `// !$*UTF8*$!
{
  archiveVersion = 1;
  objects = {
/* Begin PBXNativeTarget section */
    ${id} /* ${target} */ = {isa = PBXNativeTarget; buildPhases = (); name = ${target}; };
/* End PBXNativeTarget section */
  };
}
`,
  );
  return IOSConfig.XcodeUtils.getPbxproj(root);
}

void test("a prebuild over the last one adds the step for the mark once", () => {
  const project = projectWith("ExpoWidgetsTarget");
  addStep(project);
  addStep(project);
  equal(project.writeSync().split("shellScript = ").length - 1, 1);
  ok(project.writeSync().includes("xcrun actool"));
  throws(() => addStep(projectWith("Another")), /no target/);
});

void test("a build without the lock screen's part gets no mark", () => {
  const plain: ExpoConfig = { name: "Made", slug: "made", plugins: [["expo-camera", {}]] };
  equal(withMark(plain), plain);
  const shown: ExpoConfig = { ...plain, plugins: [["expo-widgets", {}]] };
  ok("mods" in withMark(shown));
});
