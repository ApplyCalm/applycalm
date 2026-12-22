import { useContext, useEffect, useState } from "react";
import type { CvToEdit } from "../../shared/cvs.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { formShowing } from "../profile/saves.ts";
import type { SettingsState } from "../use-settings.ts";
import { CvForm } from "./CvForm.tsx";
import { Cvs } from "./Cvs.tsx";

interface CvFormScreenProps {
  readonly route: string;
  readonly id: string;
  readonly state: SettingsState;
}

/** The form of the workspace's CV with `id`. A CV that is not there leads back to the CVs. */
export function CvFormScreen({ route, id, state }: CvFormScreenProps) {
  const [loaded, setLoaded] = useState<CvToEdit | "failed" | undefined>(undefined);
  const [now] = useState(() => new Date());
  const address = useContext(PageAddressContext);
  const [form] = useState(() => formShowing(route, address.current));
  useEffect(() => form.shown(), [form]);
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const cv = await window.applycalm.cvToEdit(id);
        if (!current) return;
        if (cv === null) address.go("#cv");
        else setLoaded(cv);
      } catch (error) {
        // The page says the CVs could not be read. The cause goes to the console.
        console.error(error);
        if (current) setLoaded("failed");
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [id, address]);
  if (loaded === undefined || loaded === "failed")
    return (
      <Cvs
        route={route}
        view={undefined}
        readFailed={loaded === "failed"}
        now={now}
        state={state}
      />
    );
  return (
    <CvForm
      route={route}
      cv={loaded}
      state={state}
      save={async (input) => {
        await window.applycalm.saveCv(input);
        if (form.open()) address.go(`#cv/${id}`);
      }}
      remove={async () => {
        await window.applycalm.removeCv(id);
        if (form.open()) address.go("#cv");
      }}
      asked={false}
    />
  );
}
