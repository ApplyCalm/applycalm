import Smartphone from "lucide-react-native/icons/smartphone";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LinkRow, Square } from "../../parts/LinkRow.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { useOffline } from "../../use.ts";
import { PhoneNameForm } from "./PhoneNameForm.tsx";

/** What the computer calls this phone. A press opens a sheet to change it. */
export function PhoneNameRow({ name }: { readonly name: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const closes = () => setOpen(false);
  return (
    <>
      <LinkRow
        mark={<Square icon={Smartphone} colour="purple" />}
        label={t("settings.phone")}
        value={name}
        disabled={useOffline()}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <Sheet onClose={closes}>
          <PhoneNameForm name={name} onClose={closes} />
        </Sheet>
      ) : null}
    </>
  );
}
