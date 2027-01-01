import AppWindow from "lucide-react-native/icons/app-window";
import { useTranslation } from "react-i18next";
import { splitAddress } from "@applycalm/core/phone-side/live/address";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Tile } from "../../parts/Tile.tsx";
import { useJobTabs } from "../../use.ts";

interface OpenPageProps {
  readonly application: string;
  readonly onOpen: () => void;
}

/** The way to the live page of the application, with the site it is on. */
export function OpenPage({ application, onOpen }: OpenPageProps) {
  const { t } = useTranslation();
  const said = useJobTabs(application);
  const tab = said?.tabs.find(({ id }) => id === said.onShow?.tab) ?? said?.tabs[0];
  const site = splitAddress(tab?.address ?? "").site;
  return (
    <Card>
      <LinkRow
        mark={<Tile icon={AppWindow} />}
        strong
        label={t("live.open")}
        note={site === "" ? undefined : site}
        address
        onPress={onOpen}
      />
    </Card>
  );
}
