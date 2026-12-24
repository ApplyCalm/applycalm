import { equal, match, throws } from "node:assert/strict";
import { test } from "node:test";
import { withoutRedirects } from "../src/native-code.ts";

const MADE = `class MainApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}`;

void test("on Android the app's connections follow no redirect, from before React starts", () => {
  const code = withoutRedirects(MADE);
  match(code, /super\.onCreate\(\)\n.*followRedirects\(false\).*\n\s+loadReactNative/);
  equal(withoutRedirects(code), code);
});

void test("a frame of another shape stops the build", () => {
  throws(() => withoutRedirects("class MainApplication"), /onCreate/);
});
