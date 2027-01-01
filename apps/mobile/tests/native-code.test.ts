import { equal, match, throws } from "node:assert/strict";
import { test } from "node:test";
import { withCheckedSockets, withoutOldTap, withoutPicture } from "../src/native-code.ts";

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

void test("on Android the check leaves a connection with TLS alone, as it sees no frame there", () => {
  const code = withCheckedSockets(MADE);
  match(
    code,
    /if \(first\) sealed = byte == 0x15 \|\| byte == 0x16\n\s+first = false\n\s+if \(sealed\) return\n/,
  );
  // A proxy answers with a header of its own, and TLS begins after it.
  match(code, /else 0\n\s+first = headerEnd == 4\n/);
});

void test("on Android a compressed frame ends the connection, as it could unpack to any size", () => {
  match(
    withCheckedSockets(MADE),
    /at == 0 && \(byte and 0xf0\) != 0x80 .*throw java\.io\.IOException/,
  );
});

void test("on Android a header line that ends without a return ends the connection", () => {
  const code = withCheckedSockets(MADE);
  match(code, /byte == 10 && headerEnd % 2 == 0\) throw java\.io\.IOException/);
});

void test("Android's switcher shows no picture of the app", () => {
  const code = withoutPicture(ACTIVITY);
  match(
    code,
    /super\.onCreate\(null\)\n\s*if \(Build\.VERSION\.SDK_INT >= 33\) setRecentsScreenshotEnabled\(false\) else window\.addFlags\(android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE\)/,
  );
  equal(withoutPicture(code), code);
});

void test("an app that Android builds again hears nothing of the tap that opened it before", () => {
  // Android gives it the old intent again, also under a tap on a newer notification.
  const code = withoutPicture(withoutOldTap(ACTIVITY));
  match(
    code,
    /savedInstanceState != null \|\| .*LAUNCHED_FROM_HISTORY.*replaceExtras\(null as Bundle\?\)\n\s+super\.onCreate\(null\)\n.*setRecents/,
  );
  equal(withoutOldTap(code), code);
});

void test("a frame of another shape stops the build", () => {
  throws(() => withCheckedSockets("class MainApplication"), /onCreate/);
  throws(() => withoutPicture("class MainActivity"), /onCreate/);
  throws(() => withoutOldTap("class MainActivity"), /onCreate/);
});
