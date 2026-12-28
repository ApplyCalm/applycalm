import { useContext, useEffect, useState } from "react";
import type { MarkedProfile } from "../../shared/profile.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import { Profile } from "./Profile.tsx";
import { ProfilePages } from "./ProfilePages.tsx";
import { formShowing, profileSaves } from "./saves.ts";
import { useNewer } from "./use-newer.ts";

type Loaded = { readonly profile: MarkedProfile } | { readonly failed: true };

async function readProfile(): Promise<Loaded> {
  try {
    return { profile: await window.applycalm.getProfile() };
  } catch (error) {
    // The page says the profile was not read. The cause goes to the developer console.
    console.error(error);
    return { failed: true };
  }
}

/** My profile as the main process keeps it in the workspace's SQLite file. */
export function ProfileScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const address = useContext(PageAddressContext);
  const [form] = useState(() => formShowing(route, address.current));
  useEffect(() => form.shown(), [form]);
  // Root gives each address its own screen, so the profile is read again after each save.
  const { loaded, setLoaded, again } = useRead(readProfile);
  const { there, taken, refused, onTake } = useNewer((profile) => setLoaded({ profile }));
  // The person's phone can change the profile meanwhile. A form keeps what the person typed.
  const listed = route === "profile";
  useEffect(() => {
    if (!listed) return undefined;
    const returned = () => void again();
    window.addEventListener("focus", returned);
    return () => window.removeEventListener("focus", returned);
  }, [listed, again]);
  if (loaded === undefined || "failed" in loaded)
    return (
      <Profile
        route={route}
        state={state}
        profile={undefined}
        readAgain={loaded === undefined ? undefined : again}
      />
    );
  const path = route.split("/").slice(1);
  return (
    <ProfilePages
      // The fields start anew on a newer version.
      key={taken}
      route={route}
      path={path}
      state={state}
      profile={loaded.profile}
      saves={profileSaves(window.applycalm, { stillOpen: form.open, go: address.go, refused })}
      elsewhere={{ there, onTake, onLeave: () => address.go("#profile") }}
    />
  );
}
