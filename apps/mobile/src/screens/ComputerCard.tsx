import type { TFunction } from "i18next";
import type { LucideIcon } from "lucide-react-native";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Download from "lucide-react-native/icons/download";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Unplug from "lucide-react-native/icons/unplug";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Connection } from "../link/phone-link.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Question } from "../parts/Question.tsx";
import { Words } from "../parts/Words.tsx";
import { link } from "../phone.ts";
import { useBeside } from "../theme/look.tsx";
import { type Colours, SPACE } from "../theme/tokens.ts";

interface Status {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly text: string;
}

const statuses = (t: TFunction): Readonly<Record<Connection, Status>> => ({
  open: { icon: CircleCheck, tone: "success", text: t("settings.open") },
  calling: { icon: RefreshCw, tone: "progress", text: t("settings.calling") },
  away: { icon: Unplug, tone: "attention", text: t("settings.away") },
  updatePhone: { icon: Download, tone: "attention", text: t("settings.updatePhone") },
  updateComputer: { icon: Download, tone: "attention", text: t("settings.updateComputer") },
});

interface FactProps {
  readonly name: string;
  readonly value: string;
  readonly icon?: Omit<Status, "text">;
}

function Fact({ name, value, icon }: FactProps) {
  const beside = useBeside();
  return (
    <View
      accessible
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        columnGap: SPACE.l,
        rowGap: SPACE.xs,
        padding: SPACE.l,
      }}
    >
      <Words tone="inkMuted">{name}</Words>
      <View
        style={{
          flexDirection: beside,
          alignItems: beside === "row" ? "center" : "flex-start",
          gap: SPACE.s,
          flexShrink: 1,
        }}
      >
        {icon === undefined ? null : <Icon {...icon} />}
        <Words selectable={icon === undefined}>{value}</Words>
      </View>
    </View>
  );
}

interface ComputerCardProps {
  readonly name?: string;
  readonly host: string;
  readonly connection: Connection;
}

/** The computer this phone is connected to, and the way to forget it. */
export function ComputerCard({ name, host, connection }: ComputerCardProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { text, ...icon } = statuses(t)[connection];
  return (
    <View style={{ gap: SPACE.m }}>
      <Card title={t("settings.computer")}>
        {name === undefined ? null : <Fact name={t("settings.name")} value={name} />}
        <Fact name={t("settings.connection")} value={text} icon={icon} />
        <Fact name={t("settings.address")} value={host} />
      </Card>
      <Button kind="danger" label={t("settings.forget")} onPress={() => setAsking(true)} />
      {asking ? (
        <Question
          danger
          title={t("settings.forgetAsk")}
          help={t("settings.forgetHelp")}
          yes={t("settings.forgetNow")}
          failed={failed ? t("settings.forgetFailed") : undefined}
          onYes={() => void link.forget().catch(() => setFailed(true))}
          onNo={() => {
            setAsking(false);
            setFailed(false);
          }}
        />
      ) : null}
    </View>
  );
}
