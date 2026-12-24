// The Android code the app adds to the project Expo writes, as React Native has no setting for it.

const START = "super.onCreate()\n";
const ACTIVITY_START = "super.onCreate(null)\n";
/** Android 13 can leave the app out of the pictures of its switcher. An older one can only refuse
 * every picture of the app, the person's own screenshots too. */
const NO_PICTURE =
  "    if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false) else window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)\n";
const LINE =
  "    com.facebook.react.modules.websocket.WebSocketModule.setCustomClientBuilder { it.followRedirects(false).socketFactory(ShortFrames) }\n";

/**
 * Ends a connection at a frame over 65,535 bytes, a message in several frames or a compressed one,
 * before Android keeps any of it. The computer sends none of them (noise.ts, phone-listener.ts).
 * Android also takes a header line that ends in LF alone, so one ends the connection too.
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
  private var headerEnd = 0
  private var at = 0
  private var rest = 0

  override fun read(): Int = super.read().also { if (it >= 0) check(it) }

  override fun read(into: ByteArray, start: Int, most: Int): Int =
      super.read(into, start, most).also { for (i in start until start + it) check(into[i].toInt() and 0xff) }

  private fun check(byte: Int) {
    if (headerEnd < 4) {
      if (byte == 10 && headerEnd % 2 == 0) throw java.io.IOException("Not a whole line end")
      headerEnd = if (byte == 10) headerEnd + 1 else if (byte == 13) (if (headerEnd == 2) 3 else 1) else 0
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

function withLine(code: string, start: string, line: string): string {
  if (!code.includes(start)) throw new Error(`Expo's code has no ${start.trim()}`);
  return code.replace(start, () => start + line);
}

/** Keeps the company and the role out of the picture Android shows of the app in its switcher. */
export const withoutPicture = (activity: string): string =>
  activity.includes(NO_PICTURE) ? activity : withLine(activity, ACTIVITY_START, NO_PICTURE);

/**
 * Android's sockets go where a redirect sends them, past the check of the address, and take a
 * message of any size. With this code such an answer ends the connection.
 */
export const withCheckedSockets = (application: string): string =>
  application.includes(LINE) ? application : withLine(application, START, LINE) + SHORT_FRAMES;
