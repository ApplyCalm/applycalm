import { equal, match, throws } from "node:assert/strict";
import { test } from "node:test";
import { withCheckedSockets, withoutPicture } from "../src/native-code.ts";

const MADE = `class MainApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}`;

const ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}`;

void test("on Android the app's connections follow no redirect, from before React starts", () => {
  const code = withCheckedSockets(MADE);
  match(code, /super\.onCreate\(\)\n.*followRedirects\(false\).*\n\s+loadReactNative/);
  equal(withCheckedSockets(code), code);
});

void test("on Android the app's connections read through the check of each frame's length", () => {
  const code = withCheckedSockets(MADE);
  match(code, /socketFactory\(ShortFrames\)/);
  match(code, /private object ShortFrames : javax\.net\.SocketFactory/);
});

void test("Android's switcher shows no picture of the app", () => {
  const code = withoutPicture(ACTIVITY);
  match(code, /super\.onCreate\(null\)\n.*setRecentsScreenshotEnabled\(false\).*FLAG_SECURE/);
  equal(withoutPicture(code), code);
});

void test("a frame of another shape stops the build", () => {
  throws(() => withCheckedSockets("class MainApplication"), /onCreate/);
  throws(() => withoutPicture("class MainActivity"), /onCreate/);
});
