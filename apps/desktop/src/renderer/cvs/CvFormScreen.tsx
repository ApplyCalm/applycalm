import { useCallback, useContext, useEffect, useState } from "react";
import type { CvEditInput, CvToEdit } from "../../shared/cvs.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { formShowing } from "../profile/saves.ts";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import type { Found } from "./CvClash.tsx";
import { CvForm } from "./CvForm.tsx";
import { Cvs } from "./Cvs.tsx";

/** The CV to edit, or null when it is not there. */
async function readCv(id: string): Promise<CvToEdit | "failed" | null> {
  try {
    return await window.applycalm.cvToEdit(id);
  } catch (error) {
    // The page says the CVs could not be read. The cause goes to the console.
    console.error(error);
    return "failed";
  }
}

interface CvFormScreenProps {
  readonly route: string;
  readonly id: string;
  readonly state: SettingsState;
}

interface OpenedProps extends Pick<CvFormScreenProps, "route" | "state"> {
  readonly cv: CvToEdit;
  /** Leaves for the page at `to`, unless the person has left the form already. */
  readonly goes: (to: string) => void;
  /** Opens the form anew on a newer one. */
  readonly onTake: (cv: CvToEdit) => void;
}

/** The form on `cv`, whose save keeps nothing once the CV is another one or gone. */
function Opened({ route, state, cv, goes, onTake }: OpenedProps) {
  const { id } = cv;
  const [there, setThere] = useState<Found["there"]>();
  const save = async (input: CvEditInput) => {
    if ((await window.applycalm.saveCv(input)) === "done") {
      goes(`#cv/${id}`);
      return undefined;
    }
    const found = await window.applycalm.cvToEdit(id);
    setThere((before) => ({ cv: found, save: (before?.save ?? 0) + 1 }));
    return "stays" as const;
  };
  return (
    <CvForm
      {...{ route, state, cv, save }}
      elsewhere={there && { there, onTake, onLeave: () => goes("#cv") }}
      remove={async () => {
        await window.applycalm.removeCv(id);
        goes("#cv");
      }}
      asked={false}
    />
  );
}

/** The form of the workspace's CV with `id`. A CV that is not there leads back to the CVs. */
export function CvFormScreen({ route, id, state }: CvFormScreenProps) {
  const read = useCallback(() => readCv(id), [id]);
  const { loaded, setLoaded, again } = useRead(read);
  const [now] = useState(() => new Date());
  const address = useContext(PageAddressContext);
  const [form] = useState(() => formShowing(route, address.current));
  useEffect(() => form.shown(), [form]);
  useEffect(() => {
    if (loaded === null) address.go("#cv");
  }, [loaded, address]);
  if (loaded === undefined || loaded === null || loaded === "failed")
    return (
      <Cvs
        route={route}
        view={undefined}
        readAgain={loaded === "failed" ? again : undefined}
        now={now}
        state={state}
      />
    );
  return (
    <Opened
      // The fields start anew on another CV.
      key={loaded.mark}
      {...{ route, state }}
      cv={loaded}
      goes={(to) => {
        if (form.open()) address.go(to);
      }}
      onTake={setLoaded}
    />
  );
}
