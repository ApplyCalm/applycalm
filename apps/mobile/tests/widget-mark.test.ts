import { deepEqual, equal, ok } from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { writeMark } from "../src/widget-mark.ts";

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
  // The drawing asks for it by the name of this folder.
  const drawing = readFileSync(join(import.meta.dirname, "../src/lock-screen/AtWork.tsx"), "utf8");
  ok(drawing.includes('assetName="Mark"'));
});
