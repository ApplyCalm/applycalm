// Where this copy of the app runs from, which says who can install a newer version of it
// (ARCHITECTURE §9).
import type { AppUpdate } from "../shared/app-update.ts";

type Variables = Readonly<Record<string, string | undefined>>;

interface Place {
  readonly platform: NodeJS.Platform;
  readonly env: Variables;
  readonly execPath: string;
}

/**
 * Whether the program at `execPath` runs out of the AppImage the variables name. An AppImage hands
 * them on to all it starts, so a terminal can give another one's to a copy from the .deb.
 */
export const inAppImage = ({ APPIMAGE, APPDIR }: Variables, execPath: string): boolean =>
  APPIMAGE !== undefined && APPDIR !== undefined && execPath.startsWith(`${APPDIR}/`);

/** Who brings a newer version, by how the app was built and where it runs. */
export function whoInstalls(
  built: AppUpdate["installs"],
  { platform, env, execPath }: Place,
): AppUpdate["installs"] {
  if (built !== "app" || platform !== "linux") return built;
  return inAppImage(env, execPath) ? "app" : "person";
}
