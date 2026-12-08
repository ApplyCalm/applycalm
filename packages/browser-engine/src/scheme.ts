// The colour scheme a tab's pages are told while Playwright is attached to them through the
// relay (ARCHITECTURE §4.5). Electron gives every page the app's appearance by itself.
import { Option, Schema } from "effect";

// Only the list of features is asked for. Every other field passes as it came, whatever it
// holds, so the rule drops nothing and no odd field lets a scheme by.
const Fields = Schema.Record(Schema.String, Schema.Unknown);
const decodeMedia = Schema.decodeUnknownOption(
  Schema.StructWithRest(Schema.Struct({ features: Schema.Array(Fields) }), [Fields]),
);

/**
 * What the tab is sent as the parameters of Playwright's command `method`. Playwright tells each
 * page and frame it attaches to that the colour scheme is light, whatever the app's is, so that
 * one feature goes on as `scheme`: the look the person chose for the tab, or empty, and with
 * empty the page keeps the scheme the app gave it.
 */
export function paramsToTab(method: string, params: unknown, scheme = ""): unknown {
  if (method !== "Emulation.setEmulatedMedia") return params ?? {};
  const media = decodeMedia(params);
  if (Option.isNone(media)) return params ?? {};
  const features = media.value.features.map((feature) =>
    feature["name"] === "prefers-color-scheme" ? { ...feature, value: scheme } : feature,
  );
  return { ...media.value, features };
}
