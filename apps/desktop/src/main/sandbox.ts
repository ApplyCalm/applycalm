// An AppImage's launcher adds --no-sandbox where Linux lets no program make the user namespace
// Chromium's sandbox needs, as Ubuntu 24.04 does. An employer's page would then run without it.

export class NoSandbox extends Error {
  constructor() {
    super("Chromium's sandbox is switched off (--no-sandbox), so the app opens no page");
  }
}

/** Stops a start on Linux with the sandbox `switchedOff`. */
export function needSandbox({
  platform,
  switchedOff,
}: Readonly<{ platform: NodeJS.Platform; switchedOff: boolean }>): void {
  if (platform === "linux" && switchedOff) throw new NoSandbox();
}
