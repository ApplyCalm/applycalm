// The Android code the app adds to the project Expo writes, as React Native has no setting for it.

const START = "super.onCreate()\n";
const ACTIVITY_START = "super.onCreate(null)\n";
/** Android 13 can leave the app out of the pictures of its switcher. An older one can only refuse
 * every picture of the app, the person's own screenshots too. */
const NO_PICTURE =
  "    if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false) else window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)\n";
/** Android builds an app it ended again with the intent that built it before. A tap on a newer
 * notification comes after that, and `expo-notifications` hears the first of the two alone. */
const NO_OLD_TAP =
  "if (savedInstanceState != null || (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) intent.replaceExtras(null as Bundle?)\n    ";
const LINE =
  "    com.facebook.react.modules.websocket.WebSocketModule.setCustomClientBuilder { it.followRedirects(false).socketFactory(ShortFrames) }\n";

/**
 * Ends a connection at a frame over 65,535 bytes, a message in several frames or a compressed one,
 * before Android keeps any of it. The computer sends none of them (noise.ts, phone-listener.ts).
 * Android also takes a header line that ends in LF alone, so one ends the connection too.
 * A connection to ApplyCalm's own server begins with a record of TLS, and passes.
 */
const SHORT_FRAMES = `
private object ShortFrames : javax.net.SocketFactory() {
  override fun createSocket(): java.net.Socket =
      object : java.net.Socket() {
        private val checked by lazy { ShortFrameStream(super.getInputStream()) }

        override fun getInputStream(): java.io.InputStream = checked
      }

  override fun createSocket(host: String, port: Int): java.net.Socket = unused()

  override fun createSocket(host: String, port: Int, from: java.net.InetAddress, at: Int): java.net.Socket = unused()

  override fun createSocket(host: java.net.InetAddress, port: Int): java.net.Socket = unused()

  override fun createSocket(host: java.net.InetAddress, port: Int, from: java.net.InetAddress, at: Int): java.net.Socket = unused()

  private fun unused(): Nothing = throw UnsupportedOperationException()
}

private class ShortFrameStream(from: java.io.InputStream) : java.io.FilterInputStream(from) {
  private var first = true
  private var sealed = false
  private var headerEnd = 0
  private var at = 0
  private var rest = 0

  override fun read(): Int = super.read().also { if (it >= 0) check(it) }

  override fun read(into: ByteArray, start: Int, most: Int): Int =
      super.read(into, start, most).also { for (i in start until start + it) check(into[i].toInt() and 0xff) }

  private fun check(byte: Int) {
    if (first) sealed = byte == 0x15 || byte == 0x16
    first = false
    if (sealed) return
    if (headerEnd < 4) {
      if (byte == 10 && headerEnd % 2 == 0) throw java.io.IOException("Not a whole line end")
      headerEnd = if (byte == 10) headerEnd + 1 else if (byte == 13) (if (headerEnd == 2) 3 else 1) else 0
      first = headerEnd == 4
    } else if (at == 4) {
      rest -= 1
      if (rest == 0) at = 0
    } else checkHead(byte)
  }

  private fun checkHead(byte: Int) {
    if (at == 0 && (byte and 0xf0) != 0x80 || at == 1 && byte > 126) throw java.io.IOException("Not a short frame")
    rest = if (at == 3) rest * 256 + byte else if (at == 0) 0 else byte
    at = if (at == 1 && byte < 126) 4 else at + 1
    if (at == 4 && rest == 0) at = 0
  }
}
`;

function having(code: string, start: string, { before = "", after = "" }): string {
  if (!code.includes(start)) throw new Error(`Expo's code has no ${start.trim()}`);
  return code.replace(start, () => before + start + after);
}

/** Keeps the company and the role out of the picture Android shows of the app in its switcher. */
export const withoutPicture = (activity: string): string =>
  activity.includes(NO_PICTURE)
    ? activity
    : having(activity, ACTIVITY_START, { after: NO_PICTURE });

/** Lets a tap on a notification open its application once, and not each time Android builds the app
 * again for the person who comes back to it. */
export const withoutOldTap = (activity: string): string =>
  activity.includes(NO_OLD_TAP)
    ? activity
    : having(activity, ACTIVITY_START, { before: NO_OLD_TAP });

/**
 * Android's sockets go where a redirect sends them, past the check of the address, and take a
 * message of any size. With this code such an answer ends the connection.
 */
export const withCheckedSockets = (application: string): string =>
  application.includes(LINE)
    ? application
    : having(application, START, { after: LINE }) + SHORT_FRAMES;
