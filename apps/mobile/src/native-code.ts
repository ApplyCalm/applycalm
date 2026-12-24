// The one line of Android code the app adds to the project Expo writes.

const START = "super.onCreate()\n";
const LINE =
  "    com.facebook.react.modules.websocket.WebSocketModule.setCustomClientBuilder { it.followRedirects(false) }\n";

/**
 * Android's sockets go where a redirect sends them, past the check of the address. With this line
 * such an answer ends the connection.
 */
export function withoutRedirects(application: string): string {
  if (application.includes(LINE)) return application;
  if (!application.includes(START)) throw new Error(`MainApplication has no ${START.trim()}`);
  return application.replace(START, () => START + LINE);
}
