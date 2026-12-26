import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RoundButton } from "../../parts/RoundButton.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { StartForm } from "./StartForm.tsx";

/** The + of a tab, which starts an application from a link. */
export function AddLink() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const closes = () => setOpen(false);
  return (
    <>
      <RoundButton icon={Plus} label={t("start.open")} onPress={() => setOpen(true)} />
      {open ? (
        <Sheet onClose={closes}>
          <StartForm onClose={closes} />
        </Sheet>
      ) : null}
    </>
  );
}
