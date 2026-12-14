import { useContext, useEffect, useState } from "react";
import type { Profile as ProfileData } from "../../shared/profile.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { Profile } from "./Profile.tsx";
import { ProfilePages } from "./ProfilePages.tsx";
import { formShowing, profileSaves } from "./saves.ts";

type Loaded = { readonly profile: ProfileData } | { readonly failed: true } | undefined;

/** My profile as the main process keeps it in the workspace's SQLite file. */
export function ProfileScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const [loaded, setLoaded] = useState<Loaded>(undefined);
  const address = useContext(PageAddressContext);
  const [form] = useState(() => formShowing(route, address.current));
  useEffect(() => form.shown(), [form]);
  // Root gives each address its own screen, so the profile is read again after each save.
  useEffect(() => {
    let current = true;
    async function load(): Promise<void> {
      try {
        const profile = await window.applycalm.getProfile();
        if (current) setLoaded({ profile });
      } catch (error) {
        // The page says the profile was not read. The cause goes to the developer console.
        console.error(error);
        if (current) setLoaded({ failed: true });
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, []);
  if (loaded === undefined || "failed" in loaded)
    return (
      <Profile route={route} state={state} profile={undefined} readFailed={loaded !== undefined} />
    );
  const path = route.split("/").slice(1);
  return (
    <ProfilePages
      route={route}
      path={path}
      state={state}
      profile={loaded.profile}
      saves={profileSaves(window.applycalm, form.open, address.go)}
    />
  );
}
